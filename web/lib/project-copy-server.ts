import {copiedCustomFields} from './copied-custom-fields';
import {readCopiedEstimates,copiedTimeValues,insertCopiedEstimate} from './time-copy';
import {defaultViewSettings} from './view-settings';
import {z} from 'zod';
import {database,WorkError} from './database';
import {projectCopyOptionsSchema} from './project-copy-options';
import {projectCopyForest} from './project-copy-plan';
import {readTaskMetadata,writeTaskMetadata,type TaskMetadata} from './task-metadata-server';
import {emptySchedule} from './task-schedule';
import {readProjectDetails} from './project-details';
import {readFieldState} from './custom-fields';
import {completeOrder,orderSchema} from './task-order';
import importedOrder from '../app/work/project-task-order.json';
import type {Project,Section,Task} from './work-types';
const id=z.string().min(1).max(200);
const schema=z.object({id,newId:z.string().uuid(),name:z.string().trim().min(1).max(300),options:projectCopyOptionsSchema.default({})}).strict();
export async function duplicateProject(payload:Record<string,unknown>,author:string){
 const v=schema.parse(payload),o=v.options,signature=JSON.stringify({...v,author});
 for(let attempt=0;attempt<3;attempt++)try{
  return await database().transaction(async q=>{
   // One consistent source snapshot; concurrent edits cannot produce a half-old copy.
   await q('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ',[]);
   await q('SELECT pg_advisory_xact_lock_shared(73526505)',[]);await q('SELECT pg_advisory_xact_lock(73526503)',[]);await q('SELECT pg_advisory_xact_lock(73526502)',[]);
   const key='project-copy:'+v.newId,previous=(await q('SELECT value FROM work.auth_settings WHERE key=$1',[key])).rows[0];
   if(previous){const saved=JSON.parse(String(previous.value));if(saved.signature!==signature)throw new WorkError('Параметры этой копии уже изменились.',409);return saved.result;}
   if((await q('SELECT id FROM work.projects WHERE id=$1',[v.newId])).rows.length)throw new WorkError('Этот идентификатор уже занят.',409);
   const source=(await q('SELECT * FROM work.projects WHERE id=$1 FOR UPDATE',[v.id])).rows[0] as unknown as Project;
   if(!source)throw new WorkError('Проект не найден.',404);
   const sections=(await q('SELECT * FROM work.sections WHERE project_id=$1 ORDER BY position,id',[v.id])).rows as unknown as Section[];
   const sources=(await q("SELECT object_id,payload FROM work.asana_sources WHERE kind='project' AND object_id=$1",[v.id])).rows as {object_id:string;payload:string}[];
   const settings=(await q('SELECT key,value FROM work.auth_settings WHERE key=ANY($1::text[])',[[`project:${v.id}`,`project-fields:${v.id}`,`task-order:project:${v.id}`,`section-order:project:${v.id}`]])).rows as {key:string;value:string}[];
   settings.push(...(await q("SELECT key,value FROM work.auth_settings WHERE key LIKE 'field-definition:%'",[])).rows as {key:string;value:string}[]);
   const members=(await q('SELECT source_id,member_id FROM work.asana_member_map',[])).rows as {source_id:string;member_id:string}[];
   const details=readProjectDetails(sources,settings,members).projectDetails[v.id];
   const found=o.tasks?(await q(o.subtasks?'WITH RECURSIVE tree AS (SELECT t.id FROM work.tasks t JOIN work.task_projects l ON l.task_id=t.id WHERE l.project_id=$1 AND t.deleted=0 UNION SELECT t.id FROM work.tasks t JOIN tree p ON t.parent_id=p.id WHERE t.deleted=0) SELECT id FROM tree LIMIT 1001':'SELECT t.id FROM work.tasks t JOIN work.task_projects l ON l.task_id=t.id WHERE l.project_id=$1 AND t.deleted=0 LIMIT 1001',[v.id])).rows.map(r=>String(r.id)):[];
   if(found.length>1000)throw new WorkError('В одной операции можно скопировать до 1000 задач.');
   const rows=(await q('SELECT * FROM work.tasks WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE',[found])).rows as unknown as Task[];
   rows.sort((a,b)=>a.created.localeCompare(b.created)||a.id.localeCompare(b.id));
   let ordered:Task[];try{ordered=projectCopyForest(rows);}catch(e){throw new WorkError((e as Error).message);}
   const mapping=new Map(rows.map(t=>[t.id,crypto.randomUUID()])),sectionMap=new Map(sections.map(s=>[s.id,crypto.randomUUID()]));
   const metadata=await readTaskMetadata(q,rows),links=(await q('SELECT * FROM work.task_projects WHERE task_id=ANY($1::text[])',[found])).rows;
   const estimates=await readCopiedEstimates(q,found);
   const files=o.attachments?(await q('SELECT * FROM work.task_files WHERE task_id=ANY($1::text[]) AND deleted=0',[found])).rows:[];
   const attachments=o.attachments?(await q('SELECT * FROM work.asana_attachments WHERE parent_id=ANY($1::text[])',[found])).rows:[];
   if(files.length){await q('SELECT pg_advisory_xact_lock(73526504)',[]);const total=Number((await q('SELECT COALESCE(SUM(size),0) AS n FROM work.task_files',[])).rows[0].n),extra=files.reduce((sum,f)=>sum+Number(f.size||0),0);if(total+extra>100*1024*1024)throw new WorkError('Для копии вложений недостаточно места. Снимите выбор «Вложения».');}
   const now=new Date().toISOString();
   await q('INSERT INTO work.projects(id,name,description,color,created) VALUES($1,$2,$3,$4,$5)',[v.newId,v.name,o.projectDescription?source.description:'',source.color,now]);
   for(const s of sections)await q('INSERT INTO work.sections(id,project_id,name,position) VALUES($1,$2,$3,$4)',[sectionMap.get(s.id),v.newId,s.name,s.position]);
   if(!sections.length)await q('INSERT INTO work.sections(id,project_id,name,position) VALUES($1,$2,$3,0)',[crypto.randomUUID(),v.newId,'Раздел без названия']);
   const save=async(key:string,value:unknown)=>q('INSERT INTO work.auth_settings(key,value) VALUES($1,$2)',[key,JSON.stringify(value)]);
   await save('project:'+v.newId,{owner:author,members:[...new Set([author,...(o.members?details?.members||[]:[])])],status:'none',due:null,resources:o.resources?details?.resources||[]:[],workingDays:details?.workingDays,workingDayMode:details?.workingDayMode,workHours:details?.workHours,scheduleVersion:0,dependencyShift:details?.dependencyShift,dependencyDirection:details?.dependencyDirection,enabledViews:details?.enabledViews,viewsVersion:details?.enabledViews?1:undefined});
   const fieldState=readFieldState(sources,settings);let fieldCopy:ReturnType<typeof copiedCustomFields>;
   try{fieldCopy=copiedCustomFields(fieldState.projectFields[v.id]||[],fieldState.fieldDefinitions,author,true);}catch(e){throw new WorkError((e as Error).message,409);}
   const fieldMap=fieldCopy.mapping,copiedFields=fieldCopy.fields;
   for(const f of fieldCopy.created)await save('field-definition:'+f.id,f);
   await save('project-fields:'+v.newId,copiedFields);
   const timeColumns=copiedFields.filter(f=>f.timeKind).map(f=>'custom:'+f.id);
   const viewSettings=timeColumns.length?{...defaultViewSettings(v.newId),columns:['assignee','due','projects',...timeColumns]}:undefined;
   if(viewSettings)await save('view:'+author+':'+v.newId,viewSettings);
   for(const t of ordered){const next=mapping.get(t.id)!,meta:TaskMetadata={...metadata.get(t.id),completedAt:null,repeat:'none',repeatRule:null};
    delete meta.repeatNextId;delete meta.repeatOccurrence;delete meta.mergedInto;delete meta.mergedFrom;delete meta.assignedBy;delete meta.assigneeSection;
    meta.customValues=copiedTimeValues(meta.customValues,estimates!==null);
    if(meta.customValues)meta.customValues=Object.fromEntries(Object.entries(meta.customValues).map(([id,value])=>[fieldMap.get(id)||id,value]));
    if(meta.kind==='approval')meta.approval='pending';
    if(!o.description)meta.descriptionHtml=null;if(!o.collaborators)meta.collaborators=[];if(!o.dates)Object.assign(meta,emptySchedule);
    if(meta.subtaskOrder)meta.subtaskOrder=meta.subtaskOrder.filter(x=>mapping.has(x)).map(x=>mapping.get(x)!);
    await q('INSERT INTO work.tasks(id,title,description,assignee,due,priority,tags,parent_id,author,created,updated) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10)',[next,t.title,o.description?t.description:'',o.assignee?t.assignee:null,o.dates?t.due:null,t.priority,o.tags?t.tags:'',t.parent_id?mapping.get(t.parent_id)||null:null,author,now]);
    if(estimates)await insertCopiedEstimate(q,next,estimates.get(t.id));
    await writeTaskMetadata(q,next,meta);
    for(const l of links.filter(l=>l.task_id===t.id))if(l.project_id===v.id||o.projects)await q('INSERT INTO work.task_projects(task_id,project_id,section_id) VALUES($1,$2,$3)',[next,l.project_id===v.id?v.newId:l.project_id,l.project_id===v.id?sectionMap.get(String(l.section_id)):l.section_id]);
    await q('INSERT INTO work.events(id,task_id,author,body,created) VALUES($1,$2,$3,$4,$5)',[crypto.randomUUID(),next,author,'Создана копия задачи в новом проекте',now]);
   }
   for(const f of files)await q('INSERT INTO work.task_files(id,task_id,author,name,data,url,size,created) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[crypto.randomUUID(),mapping.get(String(f.task_id)),author,f.name,f.data,f.url,f.size,now]);
   for(const f of attachments)await q('INSERT INTO work.asana_attachments(id,parent_id,name,url,host,created,storage_key,content_type,size) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[crypto.randomUUID(),mapping.get(String(f.parent_id)),f.name,f.url,f.host,f.created,f.storage_key,f.content_type,f.size]);
   if(o.dependencies)for(const d of (await q('SELECT d.* FROM work.task_dependencies d JOIN work.tasks t ON t.id=d.depends_on AND t.deleted=0 WHERE d.task_id=ANY($1::text[])',[found])).rows)await q('INSERT INTO work.task_dependencies(task_id,depends_on,type) VALUES($1,$2,$3)',[mapping.get(String(d.task_id)),mapping.get(String(d.depends_on))||d.depends_on,d.type||'FS']);
   const copyOrder=async(prefix:string,valid:string[],map:Map<string,string>,fallback:string[]=[])=>{const raw=settings.find(s=>s.key===prefix+v.id);const parsed=raw?orderSchema.safeParse(JSON.parse(raw.value)):null;await save(prefix+v.newId,{version:0,ids:completeOrder(parsed?.success?parsed.data.ids:[],valid,fallback).map(x=>map.get(x)!)});};
   await copyOrder('section-order:project:',sections.map(s=>s.id),sectionMap);
   const linked=new Set(links.filter(l=>l.project_id===v.id).map(l=>String(l.task_id)));
   const displayed=rows.slice().sort((a,b)=>b.created.localeCompare(a.created)||a.id.localeCompare(b.id)).filter(t=>linked.has(t.id)).map(t=>t.id);
   await copyOrder('task-order:project:',displayed,mapping,(importedOrder as Record<string,string[]>)[v.id]||[]);
   for(const t of rows){const saved=(await q('SELECT value FROM work.auth_settings WHERE key=$1',['task-order:subtasks:'+t.id])).rows[0];if(saved){const parsed=orderSchema.safeParse(JSON.parse(String(saved.value)));if(parsed.success)await save('task-order:subtasks:'+mapping.get(t.id),{version:0,ids:parsed.data.ids.filter(x=>mapping.has(x)).map(x=>mapping.get(x)!)});}}
   const result={id:v.newId,copied:rows.length,sections:Math.max(1,sections.length),...(viewSettings?{viewSettings}:{})};await save(key,{signature,result});return result;
  });
 }catch(e){if(e instanceof WorkError)throw e;const code=(e as {code?:string}).code;if((code==='40001'||code==='23505')&&attempt<2)continue;throw e;}
 throw new WorkError('Проект изменился во время копирования. Повторите действие.',409);
}
