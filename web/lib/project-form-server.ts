import {z} from 'zod';
import {randomBytes} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {database,WorkError} from './work-server';
import type {Query} from './postgres-adapter';
import {readProjectFields} from './custom-fields';
import {formDefinitionSchema,type ProjectForm,type FormDefinition} from './project-form-types';
const key=z.string().min(1).max(200);
export function decodeForm(r:Record<string,unknown>):ProjectForm{return {id:String(r.id),projectId:String(r.project_id),owner:String(r.owner),version:Number(r.version),definition:r.definition as FormDefinition,published:r.published as FormDefinition|null,publishedVersion:r.published_version===null?null:Number(r.published_version),slug:String(r.slug),enabled:!!r.enabled,deleted:!!r.deleted,updated:String(r.updated)};}
export async function projectFormFields(q:Query,project:string){const sources=(await q("SELECT object_id,payload FROM work.asana_sources WHERE kind='project' AND object_id=$1",[project])).rows as {object_id:string;payload:string}[];const settings=(await q("SELECT key,value FROM work.auth_settings WHERE key=$1 OR key LIKE 'field-definition:%'",['project-fields:'+project])).rows as {key:string;value:string}[];return readProjectFields(sources,settings)[project]||[];}
export async function validateFormDefinition(q:Query,d:FormDefinition,project:string){
 if(!(await q('SELECT id FROM work.projects WHERE id=$1 AND archived=0',[project])).rows.length)throw new WorkError('Проект недоступен или находится в архиве.',409);
 if(!(await q('SELECT id FROM work.sections WHERE id=$1 AND project_id=$2',[d.settings.section,project])).rows.length)throw new WorkError('Выберите раздел этого проекта.');
 if(d.settings.assignee&&!(await q('SELECT id FROM work.members WHERE id=$1',[d.settings.assignee])).rows.length)throw new WorkError('Исполнитель не найден.');
 await q('SELECT pg_advisory_xact_lock_shared(73526505)',[]);
 const fields=await projectFormFields(q,project);
 for(const question of d.questions){if(!question.mapping||question.mapping==='due')continue;const field=fields.find(f=>f.id===question.mapping);const allowed:Record<string,string[]>={text:['text','paragraph','email'],number:['number'],enum:['single'],multi_enum:['multi'],date:['date']};
  if(!field||field.readOnly||!(allowed[field.type]||[]).includes(question.type)||question.dateRange)throw new WorkError('Поле вопроса «'+question.label+'» недоступно или имеет другой тип.');
  if(['enum','multi_enum'].includes(field.type)&&question.options.some(o=>!field.options.some(v=>v.id===o.id&&v.enabled!==false)))throw new WorkError('Варианты вопроса «'+question.label+'» устарели. Обновите связанное поле.',409);
 }
}
export async function readProjectForms(project:string,id?:string){return database().transaction(async q=>{if(id){const row=(await q('SELECT * FROM work.project_forms WHERE id=$1',[id])).rows[0];if(!row)throw new WorkError('Форма не найдена.',404);return {form:decodeForm(row)};}key.parse(project);const rows=(await q('SELECT * FROM work.project_forms WHERE project_id=$1 ORDER BY updated DESC',[project])).rows;return {forms:rows.map(decodeForm)};});}
export async function projectFormCommand(action:string,p:Record<string,unknown>,actor:string,role:string){
 const v=z.object({id:z.string().uuid(),projectId:key.optional(),version:z.number().int().positive().optional(),definition:formDefinitionSchema.optional()}).strict().parse(p);
 return database().transaction(async q=>{
  await q('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['project-form:'+v.id]);
  const row=(await q('SELECT * FROM work.project_forms WHERE id=$1 FOR UPDATE',[v.id])).rows[0];
  if(action==='form.save'&&!row){if(!v.definition||!v.projectId||v.version!==undefined)throw new WorkError('Укажите проект и содержание новой формы.');await validateFormDefinition(q,v.definition,v.projectId);if(v.definition.settings.access==='public'&&role!=='admin')throw new WorkError('Общий доступ включает администратор.',403);
   await q('INSERT INTO work.project_forms(id,project_id,owner,definition,slug,updated) VALUES($1,$2,$3,$4,$5,$6)',[v.id,v.projectId,actor,JSON.stringify(v.definition),randomBytes(24).toString('hex'),new Date().toISOString()]);return {id:v.id,version:1};
  }
  if(!row)throw new WorkError('Форма не найдена.',404);const f=decodeForm(row);
  if(f.owner!==actor&&role!=='admin')throw new WorkError('Форму редактирует её владелец или администратор.',403);
  if(action==='form.save'&&!v.version&&isDeepStrictEqual(f.definition,v.definition)&&v.projectId===f.projectId)return {id:f.id,version:f.version};
  if(action==='form.save'&&v.version&&f.version===v.version+1&&isDeepStrictEqual(f.definition,v.definition))return {id:f.id,version:f.version};
  if(action==='form.publish'&&v.version&&f.version===v.version+1&&f.publishedVersion===f.version&&f.enabled&&!f.deleted)return {id:f.id,version:f.version};
  if(f.version!==v.version)throw new WorkError('Форма уже изменена. Сохраните свой текст и откройте актуальную версию.',409);
  if(f.deleted&&action!=='form.restore')throw new WorkError('Форма в корзине.',409);
  if(action==='form.save'){if(!v.definition)throw new WorkError('Укажите содержание формы.');await validateFormDefinition(q,v.definition,f.projectId);if(v.definition.settings.access==='public'&&role!=='admin')throw new WorkError('Общий доступ включает администратор.',403);await q('UPDATE work.project_forms SET definition=$2,version=version+1,updated=$3 WHERE id=$1',[f.id,JSON.stringify(v.definition),new Date().toISOString()]);}
  else if(action==='form.publish'){await validateFormDefinition(q,f.definition,f.projectId);if(f.definition.settings.access==='public'&&role!=='admin')throw new WorkError('Общий доступ включает администратор.',403);await q('UPDATE work.project_forms SET published=definition,published_version=version+1,version=version+1,enabled=true,updated=$2 WHERE id=$1',[f.id,new Date().toISOString()]);}
  else if(action==='form.pause')await q('UPDATE work.project_forms SET enabled=false,version=version+1 WHERE id=$1',[f.id]);
  else if(action==='form.delete')await q('UPDATE work.project_forms SET deleted=true,enabled=false,version=version+1 WHERE id=$1',[f.id]);
  else if(action==='form.restore')await q('UPDATE work.project_forms SET deleted=false,version=version+1 WHERE id=$1',[f.id]);
  else throw new WorkError('Неизвестное действие.');return {id:f.id,version:f.version+1};
 });
}
