import {z} from 'zod';
import {database,WorkError} from './database';
import {readFieldState} from './custom-fields';
import {fieldDefinitionSchema,fieldId,fieldTypes,mergeFieldOptions} from './field-definition';
import type {Query} from './postgres-adapter';
import type {CustomField} from './work-types';
import {normalizeFieldNotifications} from './custom-field-notifications';
import {normalizeTaskIdField} from './task-id-field';
import {standardTimeFields,timeFieldIds,validTimeField} from './time-fields';
import {normalizeFormula,validateFormulaGraph,formulaClosure} from './field-formula';
const version=z.number().int().nonnegative(),project=fieldId;
async function load(q:Query){
 const sources=(await q("SELECT object_id,payload FROM work.asana_sources WHERE kind='project'",[])).rows as {object_id:string;payload:string}[];
 const settings=(await q("SELECT key,value FROM work.auth_settings WHERE key LIKE 'project-fields:%' OR key LIKE 'field-definition:%' OR key LIKE 'project-field-version:%'",[])).rows as {key:string;value:string}[];
 return readFieldState(sources,settings);
}
const save=(q:Query,key:string,value:unknown)=>q('INSERT INTO work.auth_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[key,JSON.stringify(value)]);
async function projectExists(q:Query,pid:string){if(!(await q('SELECT id FROM work.projects WHERE id=$1',[pid])).rows.length)throw new WorkError('Проект не найден.',404);}
function checkVersion(current:number,wanted:number){if(current!==wanted)throw new WorkError('Поля уже изменены коллегой. Обновите список и повторите действие; введённые значения сохранены.',409);}
function validateDefinition(field:CustomField){
 if(!validTimeField(field)||Object.values(timeFieldIds).includes(field.id as typeof timeFieldIds.actual)&&!field.timeKind)throw new WorkError('Стандартное поле учёта времени имеет неверные параметры.');
 if(!fieldTypes.some(([type])=>type===field.type)||field.readOnly&&field.type!=='formula'&&field.type!=='custom_id'&&field.timeKind!=='actual')throw new WorkError('Этот тип поля пока нельзя создавать или редактировать.');
 if(new Set(field.options.map(o=>o.id)).size!==field.options.length)throw new WorkError('Варианты поля не должны повторяться.');
 if(field.options.filter(o=>o.enabled!==false).length>500)throw new WorkError('В поле можно добавить до 500 активных вариантов.');
 if(['enum','multi_enum'].includes(field.type)){if(!field.options.some(o=>o.enabled!==false))throw new WorkError('Добавьте хотя бы один вариант выбора.');}else if(field.options.length)throw new WorkError('У этого типа поля нет вариантов выбора.');
 if(field.numberFormat&&field.type!=='number'&&field.type!=='formula')throw new WorkError('Числовой формат доступен только числу и формуле.');
 if(field.formula&&field.type!=='formula')throw new WorkError('Формула доступна только вычисляемому полю.');
 if(field.numberFormat?.style==='currency'&&!field.numberFormat.currency)throw new WorkError('Выберите код валюты.');
}
function prepare(field:CustomField,all:Map<string,CustomField>){try{const normalized=normalizeTaskIdField(normalizeFieldNotifications(normalizeFormula(field,[...all.values(),field])));validateDefinition(normalized);if(normalized.type==='custom_id'&&[...all.values()].some(other=>other.id!==normalized.id&&other.idPrefix?.toUpperCase()===normalized.idPrefix))throw new WorkError('Этот префикс ID уже используется. Добавьте существующее поле из библиотеки или выберите другой префикс.',409,'ID_PREFIX_IN_USE');validateFormulaGraph([...all.values()].filter(f=>f.id!==field.id).concat(normalized));return normalized;}catch(e){if(e instanceof WorkError)throw e;throw new WorkError((e as Error).message);}}
async function checkTaskIdDefinition(q:Query,field:CustomField){
 if(field.type!=='custom_id')return;
 if(!(await q("SELECT to_regclass('work.task_id_fields') ready",[])).rows[0].ready)throw new WorkError('Поля ID ещё не установлены на сервере.',503);
 const used=(await q('SELECT field_id FROM work.task_id_fields WHERE prefix=$1 AND field_id<>$2',[field.idPrefix,field.id])).rows[0];
 if(used)throw new WorkError('Этот префикс ID уже используется. Выберите другой или добавьте существующее поле из библиотеки.',409,'ID_PREFIX_IN_USE');
}
function withInputs(fields:CustomField[],field:CustomField,all:Map<string,CustomField>){
 let required:CustomField[];try{required=formulaClosure(field,[...all.values()].filter(f=>f.id!==field.id).concat(field));}catch(e){throw new WorkError((e as Error).message);}
 const missing=required.filter(f=>f.id!==field.id&&!fields.some(v=>v.id===f.id));if(!field.library&&missing.length)throw new WorkError('Сначала добавьте входные поля формулы в проект.');
 const result=[...fields,...missing,field].filter((f,i,list)=>list.findIndex(v=>v.id===f.id)===i);if(result.length>150)throw new WorkError('Для формулы и её входных полей недостаточно свободных колонок.');return result;
}
export async function fieldCommand(action:string,p:Record<string,unknown>,user:string,role:string){
 if(!['field.create','field.update','field.attach','field.detach','field.order','field.time-enable'].includes(action))return undefined;
 return database().transaction(q=>fieldCommandInTransaction(q,action,p,user,role));
}
export async function fieldCommandInTransaction(q:Query,action:string,p:Record<string,unknown>,user:string,role:string){
  // Same lock is read-shared by value validation/copy; edits never lock task rows.
  await q('SELECT pg_advisory_xact_lock(73526505)',[]);
  const state=await load(q),all=new Map(state.fieldDefinitions.map(f=>[f.id,f]));
  if(action==='field.time-enable'){
   const v=z.object({project,version}).strict().parse(p);await projectExists(q,v.project);
   if(!(await q("SELECT to_regclass('work.time_estimates') ready",[])).rows[0].ready)throw new WorkError('Учёт времени ещё не установлен на сервере.',503);
   const fields=state.projectFields[v.project]||[],standard=standardTimeFields(user).map(f=>all.get(f.id)||f);
   if(standard.some(f=>!f.timeKind||!validTimeField(f)))throw new WorkError('Определения полей времени несовместимы.',409);
   const missing=standard.filter(f=>!fields.some(existing=>existing.id===f.id));
   if(!missing.length)return {fields:standard,version:state.fieldVersions[v.project]||0};
   checkVersion(state.fieldVersions[v.project]||0,v.version);if(fields.length+missing.length>150)throw new WorkError('Для двух полей учёта времени недостаточно свободных колонок.');
   for(const f of missing)if(!all.has(f.id))await save(q,'field-definition:'+f.id,prepare(f,all));
   await save(q,'project-fields:'+v.project,[...fields,...missing]);await save(q,'project-field-version:'+v.project,v.version+1);return {fields:standard,version:v.version+1};
  }
  if(action==='field.update'){
   const v=z.object({field:fieldDefinitionSchema,version}).strict().parse(p),old=all.get(v.field.id);if(!old)throw new WorkError('Поле не найдено.',404);
   if(role!=='admin'&&old.creator!==user)throw new WorkError('Редактировать поле может его создатель или администратор.',403);
   checkVersion(old.version||0,v.version);if(old.type!==v.field.type||old.readOnly!==v.field.readOnly||old.timeKind!==v.field.timeKind)throw new WorkError('Тип существующего поля нельзя изменить.');
   const field=prepare({...v.field,creator:old.creator||user,version:v.version+1,options:mergeFieldOptions(old.options,v.field.options)},all);
   if(old.type==='custom_id'&&old.idPrefix!==field.idPrefix)throw new WorkError('Префикс существующего ID нельзя изменить: номера задач должны сохраняться.');
   await checkTaskIdDefinition(q,field);
   for(const [pid,fields] of Object.entries(state.projectFields))if(fields.some(f=>f.id===field.id)){const next=withInputs(fields,field,all);if(next.length!==fields.length){await save(q,'project-fields:'+pid,next);await save(q,'project-field-version:'+pid,(state.fieldVersions[pid]||0)+1);}}
   await save(q,'field-definition:'+field.id,field);return {field};
  }
  const base=z.object({project,version});
  if(action==='field.create'){
   const v=base.extend({field:fieldDefinitionSchema.omit({version:true,creator:true})}).strict().parse(p);await projectExists(q,v.project);
   const signature=JSON.stringify({...v,user}),key='field-create:'+v.field.id,previous=(await q('SELECT value FROM work.auth_settings WHERE key=$1',[key])).rows[0];
   if(previous){if(JSON.parse(String(previous.value)).signature!==signature)throw new WorkError('Идентификатор поля уже использован.',409);return {field:all.get(v.field.id),version:state.fieldVersions[v.project]||0};}
   if(all.has(v.field.id))throw new WorkError('Такое поле уже существует.',409);checkVersion(state.fieldVersions[v.project]||0,v.version);
   const field=prepare({...v.field,creator:user,version:1},all);const fields=state.projectFields[v.project]||[];if(fields.length>=150)throw new WorkError('В проекте уже 150 полей.');const next=withInputs(fields,field,all);
   await checkTaskIdDefinition(q,field);
   await save(q,'field-definition:'+field.id,field);await save(q,'project-fields:'+v.project,next);await save(q,'project-field-version:'+v.project,v.version+1);await save(q,key,{signature});return {field,version:v.version+1};
  }
  const v=base.extend({id:fieldId.optional(),ids:z.array(fieldId).max(150).optional()}).strict().parse(p);await projectExists(q,v.project);checkVersion(state.fieldVersions[v.project]||0,v.version);
  let fields=state.projectFields[v.project]||[];
  if(action==='field.attach'){const field=v.id?all.get(v.id):undefined;if(!field?.library)throw new WorkError('Поле не найдено в общей библиотеке.',404);if(fields.some(f=>f.id===field.id))throw new WorkError('Поле уже добавлено в проект.',409);await checkTaskIdDefinition(q,field);fields=withInputs(fields,field,all);}
  if(action==='field.detach'){if(!v.id||!fields.some(f=>f.id===v.id))throw new WorkError('Поле не найдено в проекте.',404);if(fields.some(f=>f.id!==v.id&&f.formula&&formulaClosure(f,[...all.values()]).some(input=>input.id===v.id)))throw new WorkError('Поле используется формулой этого проекта. Сначала уберите или измените формулу.');const field=fields.find(f=>f.id===v.id)!;await save(q,'field-definition:'+field.id,field);fields=fields.filter(f=>f.id!==v.id);}
  if(action==='field.order'){if(!v.ids||new Set(v.ids).size!==fields.length||v.ids.length!==fields.length||v.ids.some(id=>!fields.some(f=>f.id===id)))throw new WorkError('Список полей уже изменился.',409);fields=v.ids.map(id=>fields.find(f=>f.id===id)!);}
  await save(q,'project-fields:'+v.project,fields);await save(q,'project-field-version:'+v.project,v.version+1);return {version:v.version+1};
}
