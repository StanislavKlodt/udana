import {database,WorkError} from './database';
import type {Query} from './postgres-adapter';
import {readFieldState} from './custom-fields';
import {fieldDefinitionSchema,nativeFieldsSchema} from './field-definition';
import {parseCsv} from './csv-document';
import {inferCsvMapping} from './csv-import-values';
import {csvImportInputSchema} from './csv-import-schema';
import {buildCsvImportPlan,csvImportSignature,csvImportUuid,type CsvImportContext} from './csv-import-plan';
import {insertCsvTaskBatch} from './csv-task-batch';
import {recordActivity} from './work-server';
import {defaultViewSettings,viewSettingsSchema} from './view-settings';
import {patchTaskView} from './saved-task-views';
import {orderSchema,completeOrder} from './task-order';
import type {Member} from './work-types';
import {csvNewProjectSchema} from './project-create-schema';
import {createProjectInTransaction,projectInitialSections} from './project-create-server';

export async function csvImportContext(q:Query,project:string,newSections?:CsvImportContext['sections']):Promise<CsvImportContext>{
 const exists=(await q('SELECT id FROM work.projects WHERE id=$1',[project])).rows.length;if(newSections&&exists)throw new WorkError('Этот идентификатор проекта уже занят.',409);if(!newSections&&!exists)throw new WorkError('Проект не найден.',404);
 const sources=(await q("SELECT object_id,payload FROM work.asana_sources WHERE kind='project' ORDER BY object_id",[])).rows as {object_id:string;payload:string}[],settings=(await q("SELECT key,value FROM work.auth_settings WHERE key LIKE 'project-fields:%' OR key LIKE 'field-definition:%' OR key LIKE 'project-field-version:%' ORDER BY key",[])).rows as {key:string;value:string}[];
 const fields=readFieldState(sources,settings);
 return {members:(await q("SELECT id,name,email FROM work.members WHERE id<>'asana-0' ORDER BY id",[])).rows as unknown as Member[],fields:fields.fieldDefinitions,projectFields:fields.projectFields[project]||[],fieldVersion:fields.fieldVersions[project]||0,sections:newSections||(await q('SELECT id,name,position FROM work.sections WHERE project_id=$1 ORDER BY position,id',[project])).rows as {id:string;name:string;position:number}[],timeAvailable:!!(await q("SELECT to_regclass('work.time_entries') ready",[])).rows[0].ready};
}
export function normalizedCsvImport(input:unknown,context:CsvImportContext){
 if(!input||typeof input!=='object'||Array.isArray(input))return csvImportInputSchema.parse(input);
 const {mapping,...rest}=input as Record<string,unknown>;
 if(mapping!==undefined)return csvImportInputSchema.parse(input);
 const base=csvImportInputSchema.omit({mapping:true}).parse(rest),document=parseCsv(base.csv,base.separator);
 return csvImportInputSchema.parse({...base,mapping:inferCsvMapping(document.headers,document.rows,context.projectFields,base.dateOrder)});
}
export async function previewCsvImport(raw:unknown,author:string){
 const project=String((raw as {project?:unknown})?.project||'');return database().transaction(async q=>{
  await q('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY',[]);const proposed=(raw as {newProject?:unknown})?.newProject;if(proposed!==undefined)csvNewProjectSchema.parse(proposed);const context=await csvImportContext(q,project,proposed===undefined?undefined:projectInitialSections(project,'blank')),input=normalizedCsvImport(raw,context),plan=buildCsvImportPlan(input,context,author),document=parseCsv(input.csv,input.separator);
  return {accountId:author,hash:plan.hash,mapping:input.mapping,headers:document.headers,delimiter:document.delimiter,total:plan.tasks.length,rows:plan.tasks.slice(0,100),issues:plan.issues.slice(0,500),errors:plan.issues.filter(i=>i.level==='error').length,warnings:plan.issues.filter(i=>i.level==='warning').length,newFields:plan.fields,availableFields:context.fields.filter(f=>context.projectFields.some(p=>p.id===f.id)||f.library),fieldsVersion:context.fieldVersion};
 });
}
async function setting(q:Query,key:string,value:unknown){await q('INSERT INTO work.auth_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[key,JSON.stringify(value)]);}
export async function importCsvInTransaction(q:Query,raw:unknown,hash:string,author:string,progress?:(processed:number,total:number)=>Promise<void>,jobLease?:string){
 const input=csvImportInputSchema.parse(raw),signature=csvImportSignature({input,hash},author),key='csv-import:'+input.importId;
 // Every endpoint of the imported graph is a new task. Existing timers, graph
 // edits and journal rows need no global mutation lock for these invisible rows.
 // A CSV-only mutex serializes field creation/replays; shared definitions still
 // exclude definition removal while ordinary task/time writes remain available.
 await q('SELECT pg_advisory_xact_lock_shared(73526505)',[]);await q('SELECT pg_advisory_xact_lock(73526530)',[]);
 await q('SELECT pg_advisory_xact_lock(73526533,hashtext($1))',[input.importId]);
 const previous=(await q('SELECT value FROM work.auth_settings WHERE key=$1',[key])).rows[0];if(previous){const receipt=JSON.parse(String(previous.value));if(receipt.signature!==signature)throw new WorkError('Этот импорт уже выполнен с другими параметрами.',409);return receipt.result;}
 if((await q("SELECT to_regclass('work.csv_import_jobs') ready",[])).rows[0].ready){const job=(await q('SELECT author,signature,state,lease,kind FROM work.csv_import_jobs WHERE id=$1',[input.importId])).rows[0];if(job&&(job.kind!=='tasks'||job.author!==author||job.signature!==signature||job.state!=='running'||!jobLease||job.lease!==jobLease))throw new WorkError('Этот импорт уже поставлен в очередь. Проверьте его состояние.',409);}
 if(input.newProject)await q('SELECT pg_advisory_xact_lock(73526508,hashtext($1))',[input.project]);
 // Preserve project/order serialization without blocking foreign-key references
 // from ordinary task creation in this same project.
 await q('SELECT id FROM work.projects WHERE id=$1 FOR NO KEY UPDATE',[input.project]);
 const context=await csvImportContext(q,input.project,input.newProject?projectInitialSections(input.project,'blank'):undefined),plan=buildCsvImportPlan(input,context,author);
 if(plan.hash!==hash)throw new WorkError('Данные или сопоставление изменились. Проверьте новый предпросмотр перед импортом.',409);
 if(plan.issues.some(i=>i.level==='error'))throw new WorkError('В файле есть ошибки. Исправьте их в предпросмотре.');
 const destination=plan.tasks.map(t=>t.id);
 if((await q('SELECT id FROM work.tasks WHERE id=ANY($1::text[])',[destination])).rows.length)throw new WorkError('Идентификаторы этого импорта уже заняты. Существующие задачи не изменены.',409);
 if(input.newProject)await createProjectInTransaction(q,{id:input.project,...input.newProject,structure:'blank'},author);
 await q("SELECT set_config('work.actor',$1,true)",[author]);
 const defs=new Map(context.fields.map(f=>[f.id,f]));for(const rawField of plan.fields){const field=fieldDefinitionSchema.parse(rawField);if(defs.has(field.id))throw new WorkError('Поле уже существует.',409);defs.set(field.id,field);await q('INSERT INTO work.auth_settings(key,value) VALUES($1,$2)',['field-definition:'+field.id,JSON.stringify(field)]);}
 const projectFields=nativeFieldsSchema.parse([...context.projectFields,...plan.attachments.map(id=>defs.get(id)!),...plan.fields]);
 const fieldsChanged=plan.fields.length>0||plan.attachments.length>0;
 if(fieldsChanged){await setting(q,'project-fields:'+input.project,projectFields);await setting(q,'project-field-version:'+input.project,context.fieldVersion+1);}
 const sections=new Map<string,string>();for(const s of context.sections||[])if(!sections.has(s.name))sections.set(s.name,s.id);
 let defaultSection=context.sections?.[0]?.id;const newSections:string[]=[];
 const createSection=async(name:string)=>{const id=csvImportUuid(input.importId+':section:'+name);await q('INSERT INTO work.sections(id,project_id,name,position) VALUES($1,$2,$3,$4)',[id,input.project,name,(context.sections?.length||0)+newSections.length]);sections.set(name,id);newSections.push(id);return id;};
 if(!defaultSection)defaultSection=await createSection('Раздел без названия');
 for(const t of plan.tasks)if(t.section&&!sections.has(t.section))await createSection(t.section);
 const now=new Date().toISOString();
 await insertCsvTaskBatch(q,plan.tasks,context,defs,author,now,input.importId,input.aggregateTime,progress);
 for(let offset=0;offset<plan.dependencies.length;offset+=500)await q(`INSERT INTO work.task_dependencies(task_id,depends_on,type) SELECT x.task,x.predecessor,x.type FROM jsonb_to_recordset($1::jsonb) AS x(task text,predecessor text,type text)`,[JSON.stringify(plan.dependencies.slice(offset,offset+500).map(d=>({task:plan.tasks[d.task].id,predecessor:plan.tasks[d.predecessor].id,type:d.type})))]);
 const memberships=plan.tasks.filter(t=>t.parentIndex===null||t.section);for(let offset=0;offset<memberships.length;offset+=500)await q(`INSERT INTO work.task_projects(task_id,project_id,section_id) SELECT x.id,$2,x.section FROM jsonb_to_recordset($1::jsonb) AS x(id text,section text)`,[JSON.stringify(memberships.slice(offset,offset+500).map(t=>({id:t.id,section:t.section?sections.get(t.section):defaultSection}))),input.project]);
 const updateOrder=async(scope:string,valid:string[],added:string[])=>{const old=(await q('SELECT value FROM work.auth_settings WHERE key=$1 FOR UPDATE',[scope])).rows[0],parsed=old?orderSchema.safeParse(JSON.parse(String(old.value))):null;await setting(q,scope,{version:(parsed?.success?parsed.data.version:0)+1,ids:completeOrder(parsed?.success?parsed.data.ids:[],valid,added)});};
 const linked=(await q('SELECT task_id FROM work.task_projects WHERE project_id=$1',[input.project])).rows.map(r=>String(r.task_id));await updateOrder('task-order:project:'+input.project,linked,plan.tasks.filter(t=>t.parentIndex===null||t.section).map(t=>t.id));
 const childOrders=new Map<number,string[]>();for(const t of plan.tasks)if(t.parentIndex!==null){const children=childOrders.get(t.parentIndex)||[];children.push(t.id);childOrders.set(t.parentIndex,children);}
 const childSettings=[...childOrders].map(([index,children])=>({key:'task-order:subtasks:'+plan.tasks[index].id,value:JSON.stringify({version:1,ids:children})}));for(let offset=0;offset<childSettings.length;offset+=500)await q(`INSERT INTO work.auth_settings(key,value) SELECT x.key,x.value FROM jsonb_to_recordset($1::jsonb) AS x(key text,value text) ON CONFLICT(key) DO UPDATE SET value=excluded.value`,[JSON.stringify(childSettings.slice(offset,offset+500))]);
 if(newSections.length)await updateOrder('section-order:project:'+input.project,[...(context.sections||[]).map(s=>s.id),...newSections],newSections);
 const viewKey='view:'+author+':'+input.project,stored=(await q('SELECT value FROM work.auth_settings WHERE key=$1 FOR UPDATE',[viewKey])).rows[0],parsed=stored?viewSettingsSchema.safeParse(JSON.parse(String(stored.value))):null,current=parsed?.success?parsed.data:defaultViewSettings(input.project),columns=[...plan.attachments,...plan.fields.map(f=>f.id)].map(id=>'custom:'+id),viewSettings=patchTaskView(current,{columns:[...current.columns,...columns.filter(c=>!current.columns.includes(c))]});
 if(columns.length)await setting(q,viewKey,viewSettings);
 const result={id:input.project,importId:input.importId,imported:plan.tasks.length,fields:plan.fields.length,sections:newSections.length,taskMap:Object.fromEntries(plan.tasks.filter(t=>t.sourceId).map(t=>[t.sourceId,t.id])),ids:destination,viewSettings};
 await q('INSERT INTO work.auth_settings(key,value) VALUES($1,$2)',[key,JSON.stringify({signature,author,result})]);await recordActivity(q,destination[0],author,'Импорт CSV: '+plan.tasks.length+' задач',[]);return result;
}
export async function importCsv(raw:unknown,hash:string,author:string){return database().transaction(q=>importCsvInTransaction(q,raw,hash,author));}
export async function csvImportStatus(id:string,author:string){const row=await database().prepare('SELECT value FROM auth_settings WHERE key=?').bind('csv-import:'+id).first<{value:string}>();if(!row)return {done:false,accountId:author};const receipt=JSON.parse(row.value);if(receipt.author!==author)throw new WorkError('Импорт не найден.',404);return {done:true,accountId:author,result:receipt.result};}
