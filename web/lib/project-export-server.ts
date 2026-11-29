import {database,WorkError} from './database';
import type {Query} from './postgres-adapter';
import type {Task,WorkData,CustomField,CustomValue} from './work-types';
import {readTaskMetadata} from './task-metadata-server';
import {readFieldState} from './custom-fields';
import {timeTrackingProjection,applyTimeProjection} from './time-tracking-projection';
import {applyFormulaValues} from './field-formula';
import {formatTrackedTime} from './time-tracking';
import {projectExportSchema,type ProjectExportRequest} from './project-export-schema';
import type {ExportTable,ExportCell} from './export-table';

const scopeSql='WITH RECURSIVE scope AS (SELECT t.id FROM work.tasks t JOIN work.task_projects l ON l.task_id=t.id WHERE l.project_id=$1 AND t.deleted=0 UNION SELECT t.id FROM work.tasks t JOIN scope p ON t.parent_id=p.id WHERE t.deleted=0) SELECT t.* FROM work.tasks t JOIN scope s ON s.id=t.id ORDER BY t.created,t.id LIMIT 20001';
function fieldCell(f:CustomField,v:CustomValue|undefined,data:WorkData):ExportCell{
 if(v===null||v===undefined)return null;
 if(f.timeKind)return formatTrackedTime(Math.round(Number(v)*60000));
 if(f.type==='enum')return f.options.find(o=>o.id===String(v))?.name||String(v);
 if(Array.isArray(v))return v.map(id=>f.type==='people'?data.members.find(m=>m.id===id)?.name||id:f.options.find(o=>o.id===id)?.name||id).join(', ');
 return v;
}
function orderedTasks(tasks:Task[]){
 const ids=new Set(tasks.map(t=>t.id)),children=new Map<string,Task[]>();for(const t of tasks)if(t.parent_id&&ids.has(t.parent_id))children.set(t.parent_id,[...(children.get(t.parent_id)||[]),t]);
 const result:Task[]=[],seen=new Set<string>(),visit=(root:Task)=>{const stack=[root];while(stack.length){const t=stack.pop()!;if(seen.has(t.id))continue;seen.add(t.id);result.push(t);stack.push(...(children.get(t.id)||[]).slice().reverse());}};
 for(const t of tasks)if(!t.parent_id||!ids.has(t.parent_id))visit(t);for(const t of tasks)visit(t);return result;
}
export async function readProjectExport(q:Query,input:unknown,account:string):Promise<ExportTable>{
 const v=projectExportSchema.parse(input);
 if(!(await q('SELECT id FROM work.projects WHERE id=$1',[v.project])).rows.length)throw new WorkError('Проект не найден.',404);
 const tasks=(await q(scopeSql,[v.project])).rows as unknown as Task[];if(tasks.length>20000)throw new WorkError('Для экспорта выберите проект с меньшим числом задач.',413);
 if(v.kind==='time')return timeTable(q,v,tasks.map(t=>t.id));
 const links=(await q('SELECT * FROM work.task_projects WHERE task_id=ANY($1::text[])',[tasks.map(t=>t.id)])).rows as unknown as WorkData['links'];
 const sources=(await q("SELECT object_id,payload FROM work.asana_sources WHERE kind='project'",[])).rows as {object_id:string;payload:string}[],settings=(await q("SELECT key,value FROM work.auth_settings WHERE key LIKE 'project-fields:%' OR key LIKE 'field-definition:%'",[])).rows as {key:string;value:string}[];
 const fields=readFieldState(sources,settings),metadata=await readTaskMetadata(q,tasks);
 let data={tasks,links,...fields,members:(await q('SELECT * FROM work.members',[])).rows,projects:(await q('SELECT * FROM work.projects',[])).rows,sections:(await q('SELECT * FROM work.sections',[])).rows,taskDetails:Object.fromEntries(metadata),comments:[],events:[],inbox:[],portfolios:[],portfolioLinks:[],me:{id:account},timeTracking:await timeTrackingProjection(q,undefined,tasks.map(t=>t.id))} as unknown as WorkData;
 applyTimeProjection(tasks,data.taskDetails!,data.timeTracking);data=applyFormulaValues(data);
 const projectIds=new Set([v.project,...(v.fields==='all'?links.map(l=>l.project_id):[])]),custom=new Map<string,CustomField>();
 for(const pid of projectIds)for(const field of data.projectFields?.[pid]||[])custom.set(field.id,field);
 const base=['Task ID','Created At','Completed At','Last Modified','Name','Section/Column','Assignee','Assignee Email','Start Date','Due Date','Tags','Notes','Projects','Parent task','Blocked By (Dependencies)','Blocking (Dependencies)','Work Parent ID','Work Dependencies','Work Estimated Time','Work Estimate State','Work Actual Milliseconds','Work Priority','Work Task Type','Work Collaborators'];
 const customFields=[...custom.values()],labels=customFields.map(f=>base.includes(f.name)||customFields.filter(x=>x.name===f.name).length>1?f.name+' ['+f.id+']':f.name);
 if(base.length+labels.length>16384||tasks.length*(base.length+labels.length)>1_000_000)throw new WorkError('В выгрузке слишком много ячеек. Выберите только поля текущего проекта или разделите данные на проекты.',413);
 const dependencies=(await q('SELECT * FROM work.task_dependencies WHERE task_id=ANY($1::text[]) OR depends_on=ANY($1::text[])',[tasks.map(t=>t.id)])).rows;
 const names=new Map(tasks.map(t=>[t.id,t.title])),estimates=new Map(data.timeTracking?.estimates.map(e=>[e.task,e.minutes]));
 const rows=orderedTasks(tasks).map(t=>{const m=data.members.find(m=>m.id===t.assignee),d=data.taskDetails?.[t.id],l=links.find(l=>l.task_id===t.id&&l.project_id===v.project);
  return [t.id,t.created,d?.completedAt||null,t.updated,t.title,data.sections.find(s=>s.id===l?.section_id)?.name||null,m?.name||null,m?.email||null,d?.start||null,t.due,t.tags,t.description,links.filter(l=>l.task_id===t.id).map(l=>data.projects.find(p=>p.id===l.project_id)?.name||l.project_id).join(', '),t.parent_id?names.get(t.parent_id)||t.parent_id:null,dependencies.filter(e=>e.task_id===t.id).map(e=>names.get(String(e.depends_on))||String(e.depends_on)).join(', '),dependencies.filter(e=>e.depends_on===t.id).map(e=>names.get(String(e.task_id))||String(e.task_id)).join(', '),t.parent_id,JSON.stringify(dependencies.filter(e=>e.task_id===t.id).map(e=>({task:String(e.depends_on),type:String(e.type)}))),estimates.has(t.id)&&estimates.get(t.id)!==null?formatTrackedTime(Number(estimates.get(t.id))*60000):null,data.timeTracking?(estimates.has(t.id)?estimates.get(t.id)===null?'cleared':'set':'unset'):null,data.timeTracking&&Object.hasOwn(data.timeTracking.actual,t.id)?data.timeTracking.actual[t.id]:null,t.priority,d?.kind||'default_task',(d?.collaborators||[]).join(', '),...customFields.map(f=>fieldCell(f,d?.customValues?.[f.id],data))] as ExportCell[];
 });
 return {headers:[...base,...labels],rows};
}
async function timeTable(q:Query,v:Extract<ProjectExportRequest,{kind:'time'}>,ids:string[]):Promise<ExportTable>{
 if(!(await q("SELECT to_regclass('work.time_entries') ready",[])).rows[0].ready)throw new WorkError('Учёт времени ещё не подключён.',503);
 const values:unknown[]=[v.project],clauses=['NOT e.deleted','t.deleted=0'];
 if(v.includeUnassigned){values.push(ids);clauses.push('(e.project_id=$1 OR (e.project_id IS NULL AND e.task_id=ANY($2::text[])))');}else clauses.push('e.project_id=$1');
 if(v.from){values.push(v.from);clauses.push('e.entered_on >= $'+values.length+'::date');}if(v.to){values.push(v.to);clauses.push('e.entered_on <= $'+values.length+'::date');}
 const result=await q(`SELECT e.*,e.entered_on::text entry_day,t.title,m.name,m.email,p.name project_name FROM work.time_entries e JOIN work.tasks t ON t.id=e.task_id JOIN work.members m ON m.id=e.member_id LEFT JOIN work.projects p ON p.id=e.project_id WHERE ${clauses.join(' AND ')} ORDER BY e.entered_on,e.member_id,e.task_id,e.id LIMIT 50001`,values);
 if(result.rows.length>50000)throw new WorkError('Слишком много записей времени. Выберите меньший период.',413);
 return {headers:['Time Entry ID','Task ID','Task name','Employee','Employee email','Employee ID','Project','Project ID','Date','Duration','Duration (ms)','Description','Source','Work Time CSV'],rows:result.rows.map(r=>{const ms=Number(r.duration_ms);if(!Number.isSafeInteger(ms))throw new WorkError('Длительность выходит за допустимый диапазон.',413);return [String(r.id),String(r.task_id),String(r.title),String(r.name),String(r.email||''),String(r.member_id),r.project_name===null?null:String(r.project_name),r.project_id===null?null:String(r.project_id),String(r.entry_day),formatTrackedTime(ms),ms,String(r.description),String(r.source),1];})};
}
export async function projectExportRead(input:unknown,account:string){return database().transaction(async q=>{await q('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY',[]);return readProjectExport(q,input,account);});}
