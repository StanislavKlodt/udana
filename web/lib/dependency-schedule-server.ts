import {createHash} from 'node:crypto';
import type {Query} from './postgres-adapter';
import type {Task} from './work-types';
import {WorkError} from './database';
import {readTaskMetadata,writeTaskMetadata,type TaskMetadata} from './task-metadata-server';
import {configureSchedule,instantParts} from './task-schedule';
import {dependencyDates,type DependencyShift,type DependencyDirection,type DependencyEdge,type SchedulePreview,type ScheduleDateEdit} from './dependency-schedule';
import {dependencyEndpoints} from './dependency-types';
import {workDays,workingOffset} from './work-schedule';
import {recordTaskUpdate} from './task-history';

export async function planDependentDates(q:Query,root:Task,due:string|null,meta:TaskMetadata,patch:Record<string,unknown>,projectId?:string,expected?:Record<string,number>,edits:ScheduleDateEdit[]=[]){
 // Date writers hold the graph lock before task rows. Settings writers lock the project row.
 await q('SELECT p.id FROM work.projects p JOIN work.task_projects tp ON tp.project_id=p.id WHERE tp.task_id=$1 ORDER BY p.id FOR SHARE OF p',[root.id]);
 const projects=(await q("SELECT p.project_id,s.value FROM work.task_projects p LEFT JOIN work.auth_settings s ON s.key='project:'||p.project_id WHERE p.task_id=$1 ORDER BY p.project_id",[root.id])).rows;
 if(projectId&&!projects.some(p=>p.project_id===projectId))throw new WorkError('Задача не принадлежит этому проекту.');
 const modes=projects.map(p=>{let settings:Record<string,unknown>={};try{settings=JSON.parse(String(p.value||'{}'));}catch{}return {id:String(p.project_id),settings};});
 const chosen=projectId?modes.find(p=>p.id===projectId):modes.find(p=>['maintain','consume'].includes(String(p.settings.dependencyShift)));
 const mode=chosen?.settings.dependencyShift as DependencyShift||'none',direction=chosen?.settings.dependencyDirection as DependencyDirection||'all';
 let days:readonly number[];try{days=workDays(chosen?.settings.workingDays as number[]|undefined);}catch{throw new WorkError('В проекте задан некорректный рабочий график.');}
 const allEdges=(await q('SELECT task_id,depends_on,type,version FROM work.task_dependencies ORDER BY task_id,depends_on',[])).rows as DependencyEdge[];
 const ids=new Set([root.id]),queue=[root.id];
 for(let i=0;i<queue.length;i++)for(const e of allEdges){const next=e.task_id===queue[i]?e.depends_on:e.depends_on===queue[i]?e.task_id:null;if(next&&!ids.has(next)){ids.add(next);queue.push(next);}}
 const edges=allEdges.filter(e=>ids.has(e.task_id)&&ids.has(e.depends_on));
 const tasks=(await q('SELECT * FROM work.tasks WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE',[[...ids]])).rows as Task[];
 const metadata=await readTaskMetadata(q,tasks);
 const manual:Record<string,{due:string;start:string|null}>={};
 if(edits.length&&mode==='none')throw new WorkError('Для ручного плана включите перенос зависимых задач в проекте.');
 for(const edit of edits){const t=tasks.find(t=>t.id===edit.id);if(!t||t.deleted||t.completed||!t.due)throw new WorkError('Ручная дата относится к недоступной или не связанной задаче.');if(t.version!==edit.version)throw new WorkError('Задача с ручной датой уже изменена коллегой. Обновите план.',409);manual[edit.id]={due:edit.due,start:edit.start};}
 // Use each task's own zone; keep wall-clock times when its calendar days shift.
 const local=tasks.map(t=>{const m=metadata.get(t.id),zone=t.id===root.id?meta.timeZone||m?.timeZone||'UTC':m?.timeZone||'UTC';return m?.dueAt?{...t,due:instantParts(m.dueAt,zone).date}:t;});
 const details=Object.fromEntries(tasks.map(t=>{const m=metadata.get(t.id)||{},zone=t.id===root.id?meta.timeZone||m.timeZone||'UTC':m.timeZone||'UTC';return [t.id,{...m,start:m.startAt?instantParts(m.startAt,zone).date:m.start}];}));
 let changes;try{changes=dependencyDates(local,details,edges,root.id,due,mode,direction,{workingDays:days,start:meta.start,manual});}catch(e){throw new WorkError(e instanceof Error?e.message:'Не удалось сдвинуть цепочку зависимостей.');}
 // Validate every resulting schedule before returning a plan or writing any row.
 for(const change of changes){const m={...metadata.get(change.id),start:change.start};if(!change.start)m.startTime=null;try{configureSchedule(m,change.due,{due:change.due,start:change.start},!manual[change.id]);}catch(e){throw new WorkError(e instanceof Error?e.message:'Проверьте ручную дату.');}}
 if(expected)for(const change of changes)if(expected[change.id]!==tasks.find(t=>t.id===change.id)!.version)throw new WorkError('Связанная задача уже изменена коллегой. Обновите план перед переносом.',409);
 const beforeRoot=local.find(t=>t.id===root.id)!;
 const preview:SchedulePreview={signature:'',projectId:chosen?.id||null,mode,workingDays:[...days],changes:[{id:root.id,title:root.title,version:root.version,before:{due:beforeRoot.due,start:details[root.id].start||null},after:{due,start:meta.start||null}},...changes.map(c=>{const t=local.find(t=>t.id===c.id)!;return {id:t.id,title:t.title,version:t.version,before:{due:t.due,start:details[t.id].start||null},after:{due:c.due,start:c.start}};})]};
 for(const edit of edits)if(!preview.changes.some(r=>r.id===edit.id)){const t=local.find(t=>t.id===edit.id)!;preview.changes.push({id:t.id,title:t.title,version:t.version,before:{due:t.due,start:details[t.id].start||null},after:{due:edit.due,start:edit.start}});}
 for(const row of preview.changes){const m=row.id===root.id?meta:metadata.get(row.id)||{};row.timeZone=m.timeZone||'UTC';row.dueTime=m.dueTime||null;row.startTime=row.after.start?m.startTime||null:null;}
 const after=new Map(preview.changes.map(r=>[r.id,r.after])),active=new Map(local.filter(t=>!t.completed&&!t.deleted&&t.due).map(t=>[t.id,t]));
 preview.warnings=[];
 for(const e of edges){const a=active.get(e.depends_on),b=active.get(e.task_id);if(!a||!b||!after.has(a.id)&&!after.has(b.id))continue;const end=dependencyEndpoints(e.type),x=after.get(a.id)||{due:a.due,start:details[a.id].start||null},y=after.get(b.id)||{due:b.due,start:details[b.id].start||null};const source=end.source==='start'?x.start||x.due:x.due,target=end.target==='start'?y.start||y.due:y.due;if(source&&target&&target<workingOffset(source,end.gap,days))preview.warnings.push('Конфликт зависимости: «'+a.title+'» → «'+b.title+'». Выбранные вручную даты сохранены в плане.');}
 preview.signature=createHash('sha256').update(JSON.stringify({projects:modes,edges,versions:tasks.map(t=>[t.id,t.version,t.completed,t.deleted]),patch,meta,edits:[...edits].sort((a,b)=>a.id.localeCompare(b.id)),changes:preview.changes})).digest('hex');
 return {preview,changes,tasks,metadata,manual};
}

export async function applyDependentDates(q:Query,plan:Awaited<ReturnType<typeof planDependentDates>>,author:string){
 for(const change of plan.changes){
  const task=plan.tasks.find(t=>t.id===change.id)!,before=plan.metadata.get(task.id)||{},after:TaskMetadata={...before,start:change.start};
  if(!change.start)after.startTime=null;
  const patch={due:change.due,start:change.start};
  try{configureSchedule(after,change.due,patch,!plan.manual[change.id]);}catch(e){throw new WorkError(e instanceof Error?e.message:'Не удалось сохранить связанный срок.');}
  await q('UPDATE work.tasks SET due=$2,version=version+1,updated=$3 WHERE id=$1',[task.id,change.due,new Date().toISOString()]);
  await writeTaskMetadata(q,task.id,after);
  await recordTaskUpdate(q,task,patch,before,after,author,plan.manual[change.id]?'Срок изменён вручную в плане переноса':'Срок сдвинут по зависимости');
 }
 return plan.changes.map(c=>c.id);
}
