import {z} from 'zod';
import {database,WorkError} from './database';
import {builtinProjectTemplates} from './project-template-catalog';
import {captureProjectTemplate} from './project-template-snapshot';
import {templateDate,templateAnchor,templateSummary,type ProjectTemplate} from './project-template-types';
import {copiedCustomFields} from './copied-custom-fields';
import {readCopiedEstimates,copiedTimeValues,insertCopiedEstimate} from './time-copy';
import {readFieldState} from './custom-fields';
import {configureSchedule,emptySchedule} from './task-schedule';
import {writeTaskMetadata,type TaskMetadata} from './task-metadata-server';
import {projectCopyForest} from './project-copy-plan';
import {defaultViewSettings} from './view-settings';
import type {Query} from './postgres-adapter';
import type {Task} from './work-types';

const id=z.string().min(1).max(200),name=z.string().trim().min(1).max(300);
const key=(id:string)=>'project-template:'+id;
const saveSetting=(q:Query,key:string,value:unknown)=>q('INSERT INTO work.auth_settings(key,value) VALUES($1,$2)',[key,JSON.stringify(value)]);
async function load(q:Query,id:string,lock=false):Promise<ProjectTemplate>{
 const builtin=builtinProjectTemplates.find(t=>t.id===id);if(builtin)return structuredClone(builtin);
 const row=(await q('SELECT value FROM work.auth_settings WHERE key=$1'+(lock?' FOR UPDATE':''),[key(id)])).rows[0];
 if(!row)throw new WorkError('Шаблон не найден.',404);return JSON.parse(String(row.value));
}
function editable(t:ProjectTemplate,user:string,role:string){if(t.id.startsWith('builtin:')||t.editAccess!=='team'&&t.owner!==user&&role!=='admin')throw new WorkError('У вас нет права редактировать этот шаблон.',403);}
export async function projectTemplates(id?:string){
 if(id)return {template:await database().transaction(q=>load(q,id))};
 const rows=await database().prepare("SELECT value FROM auth_settings WHERE key LIKE 'project-template:%'").all();
 return {templates:[...builtinProjectTemplates,...rows.results.map(r=>JSON.parse(String(r.value)) as ProjectTemplate)].map(templateSummary)};
}
export async function projectTemplateCommand(action:string,p:Record<string,unknown>,user:string,role:string){
 for(let attempt=0;attempt<3;attempt++)try{return await templateCommand(action,p,user,role);}catch(e){if(e instanceof WorkError)throw e;if(['40001','23505'].includes(String((e as {code?:string}).code))&&attempt<2)continue;throw e;}
}
async function templateCommand(action:string,p:Record<string,unknown>,user:string,role:string){
 if(action==='template.save'){
  const v=z.object({id:z.string().uuid(),projectId:id,name,description:z.string().max(10000).default(''),editAccess:z.enum(['team','owner']).default('team')}).strict().parse(p),signature=JSON.stringify({...v,user});
  return database().transaction(async q=>{
   await q('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ',[]);
   await q('SELECT pg_advisory_xact_lock(73526509,hashtext($1))',[v.id]);
   const prior=(await q('SELECT value FROM work.auth_settings WHERE key=$1',['project-template-save:'+v.id])).rows[0];
   if(prior){const receipt=JSON.parse(String(prior.value));if(receipt.signature!==signature)throw new WorkError('Шаблон уже сохранён с другими параметрами.',409);return receipt.result;}
   if((await q('SELECT key FROM work.auth_settings WHERE key=$1',[key(v.id)])).rows.length)throw new WorkError('Идентификатор шаблона занят.',409);
   const snapshot=await captureProjectTemplate(q,v.projectId),now=new Date().toISOString();
   const t:ProjectTemplate={id:v.id,name:v.name,description:v.description,editAccess:v.editAccess,category:'team',owner:user,version:1,deleted:false,created:now,updated:now,lastUsed:null,sourceProject:v.projectId,snapshot};
   const result={id:v.id};await saveSetting(q,key(v.id),t);await saveSetting(q,'project-template-save:'+v.id,{signature,result});return result;
  });
 }
 if(['template.update','template.delete','template.restore','template.refresh'].includes(action)){
  const v=z.object({id,version:z.number().int().min(1),name:name.optional(),description:z.string().max(10000).optional(),editAccess:z.enum(['team','owner']).optional()}).strict().parse(p);
  return database().transaction(async q=>{
   // Refresh reads all source records from one snapshot; other edits lock only this template.
   if(action==='template.refresh')await q('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ',[]);
   const t=await load(q,v.id,true);editable(t,user,role);
   if(t.version!==v.version)throw new WorkError('Шаблон изменился. Обновите библиотеку перед сохранением.',409);
   if(t.deleted&&action!=='template.restore')throw new WorkError('Шаблон находится в корзине.',409);
   if(v.editAccess&&t.owner!==user&&role!=='admin')throw new WorkError('Доступ меняет владелец шаблона.',403);
   if(action==='template.refresh'){if(!t.sourceProject)throw new WorkError('У шаблона нет исходного проекта.');t.snapshot=await captureProjectTemplate(q,t.sourceProject);}
   const next={...t,...(action==='template.update'?{name:v.name||t.name,description:v.description??t.description,editAccess:v.editAccess||t.editAccess}:{}),deleted:action==='template.delete'?true:action==='template.restore'?false:t.deleted,version:t.version+1,updated:new Date().toISOString()};
   await q('UPDATE work.auth_settings SET value=$1 WHERE key=$2',[JSON.stringify(next),key(t.id)]);return {id:t.id,version:next.version};
  });
 }
 if(action==='template.create-project'){
  const v=z.object({templateId:id,templateVersion:z.number().int().min(1),id:z.string().uuid(),name,startDate:templateDate,keepAssignees:z.boolean().default(true),initialView:z.enum(['list','board','timeline','calendar']).default('list')}).strict().parse(p),signature=JSON.stringify({...v,user});
  return database().transaction(async q=>{
   await q('SELECT pg_advisory_xact_lock_shared(73526505)',[]);
   await q('SELECT pg_advisory_xact_lock(73526508,hashtext($1))',[v.id]);
   const receiptKey='template-create:'+v.id,prior=(await q('SELECT value FROM work.auth_settings WHERE key=$1',[receiptKey])).rows[0];
   if(prior){const receipt=JSON.parse(String(prior.value));if(receipt.signature!==signature)throw new WorkError('Этот запрос уже создал другой проект.',409);return receipt.result;}
   if((await q('SELECT id FROM work.projects WHERE id=$1',[v.id])).rows.length)throw new WorkError('Идентификатор проекта занят.',409);
   const t=await load(q,v.templateId,true);if(t.deleted)throw new WorkError('Шаблон находится в корзине.',409);if(t.version!==v.templateVersion)throw new WorkError('Шаблон обновлён. Откройте его заново.',409);
   const timeReady=await readCopiedEstimates(q,[]);if(timeReady===null&&t.snapshot.tasks.some(task=>task.estimatedMinutes!==undefined))throw new WorkError('Сначала подключите модуль учёта времени.',503);
   const s=t.snapshot,members=new Set((await q('SELECT id FROM work.members',[])).rows.map(m=>String(m.id))),sectionMap=new Map(s.sections.map(x=>[x.id,crypto.randomUUID()])),taskMap=new Map(s.tasks.map(x=>[x.id,crypto.randomUUID()]));
   const sources=(await q("SELECT object_id,payload FROM work.asana_sources WHERE kind='project'",[])).rows as {object_id:string;payload:string}[];
   const settings=(await q("SELECT key,value FROM work.auth_settings WHERE key LIKE 'project-fields:%' OR key LIKE 'field-definition:%'",[])).rows as {key:string;value:string}[];
   let fieldCopy:ReturnType<typeof copiedCustomFields>;
   try{fieldCopy=copiedCustomFields(s.fields,readFieldState(sources,settings).fieldDefinitions,user);}catch(e){throw new WorkError((e as Error).message,409);}
   const fieldMap=fieldCopy.mapping;
   if(!members.has(user))throw new WorkError('Участник не найден.',404);
   const now=new Date().toISOString(),anchor=templateAnchor(s),days=anchor?Math.round((Date.parse(v.startDate+'T12:00:00Z')-Date.parse(anchor+'T12:00:00Z'))/86400000):0;
   const shift=(d:string|null)=>d?new Date(Date.parse(d+'T12:00:00Z')+days*86400000).toISOString().slice(0,10):null;
   await q('INSERT INTO work.projects(id,name,description,color,created) VALUES($1,$2,$3,$4,$5)',[v.id,v.name,s.description,s.color,now]);
   for(const [position,section] of s.sections.entries())await q('INSERT INTO work.sections(id,project_id,name,position) VALUES($1,$2,$3,$4)',[sectionMap.get(section.id),v.id,section.name,position]);
   const fields=fieldCopy.fields;
   for(const field of fieldCopy.created)await saveSetting(q,'field-definition:'+field.id,field);
   await saveSetting(q,'project-fields:'+v.id,fields);
   await saveSetting(q,'project:'+v.id,{owner:user,members:[user],status:'none',due:null,resources:s.resources,workingDays:s.workingDays,workingDayMode:s.workingDayMode,workHours:s.workHours,scheduleVersion:0,enabledViews:[...new Set([...s.views,v.initialView])],viewsVersion:1});
   const viewSettings={...defaultViewSettings(v.id),view:v.initialView,showEmptyGroups:true,columns:['assignee','due','projects',...fields.filter(f=>f.timeKind).map(f=>'custom:'+f.id)]};
   await saveSetting(q,'view:'+user+':'+v.id,viewSettings);
   const ordered=projectCopyForest(s.tasks.map(t=>({...t,parent_id:t.parent,created:now})) as unknown as Task[]);
   for(const row of ordered){const task=s.tasks.find(x=>x.id===row.id)!,nextId=taskMap.get(task.id)!,due=shift(task.due),meta:TaskMetadata={...emptySchedule,start:shift(task.start),dueTime:task.dueTime,startTime:task.startTime,timeZone:task.timeZone,kind:task.kind,descriptionHtml:task.descriptionHtml,completedAt:null,collaborators:[],repeat:'none',customValues:Object.fromEntries(Object.entries(copiedTimeValues(task.customValues,timeReady!==null)||{}).filter(([id])=>fieldMap.has(id)).map(([id,value])=>[fieldMap.get(id)!,s.fields.find(f=>f.id===id)?.type==='people'&&Array.isArray(value)?value.filter(id=>members.has(id)):value])),...(task.kind==='approval'?{approval:'pending' as const}:{})};
    configureSchedule(meta,due,{due,start:meta.start},true);
    await q('INSERT INTO work.tasks(id,title,description,assignee,due,priority,tags,parent_id,author,created,updated) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10)',[nextId,task.title,task.description,v.keepAssignees&&task.assignee&&members.has(task.assignee)?task.assignee:null,due,task.priority,task.tags,task.parent?taskMap.get(task.parent):null,user,now]);
    if(timeReady)await insertCopiedEstimate(q,nextId,task.estimatedMinutes);
    await writeTaskMetadata(q,nextId,meta);
    if(task.section||!task.parent)await q('INSERT INTO work.task_projects(task_id,project_id,section_id) VALUES($1,$2,$3)',[nextId,v.id,sectionMap.get(task.section||s.sections[0].id)]);
    await q('INSERT INTO work.events(id,task_id,author,body,created) VALUES($1,$2,$3,$4,$5)',[crypto.randomUUID(),nextId,user,'Создано из шаблона «'+t.name+'»',now]);
   }
   for(const d of s.dependencies)await q('INSERT INTO work.task_dependencies(task_id,depends_on,type) VALUES($1,$2,$3)',[taskMap.get(d.task),taskMap.get(d.predecessor),d.type]);
   await saveSetting(q,'section-order:project:'+v.id,{version:0,ids:s.sections.map(x=>sectionMap.get(x.id))});
   await saveSetting(q,'task-order:project:'+v.id,{version:0,ids:s.tasks.filter(x=>x.section||!x.parent).map(x=>taskMap.get(x.id))});
   for(const parent of s.tasks){const children=s.tasks.filter(x=>x.parent===parent.id);if(children.length)await saveSetting(q,'task-order:subtasks:'+taskMap.get(parent.id),{version:0,ids:(s.subtaskOrders[parent.id]||children.map(x=>x.id)).map(id=>taskMap.get(id))});}
   if(!t.id.startsWith('builtin:'))await q('UPDATE work.auth_settings SET value=$1 WHERE key=$2',[JSON.stringify({...t,lastUsed:now}),key(t.id)]);
   const result={id:v.id,tasks:s.tasks.length,viewSettings};await saveSetting(q,receiptKey,{signature,result});return result;
  });
 }
 return undefined;
}
