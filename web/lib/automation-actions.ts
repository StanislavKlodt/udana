import {automationCreatedSchedule} from './automation-created-schedule';
import {automationDateRangePatch} from './automation-dates';
import {createHash} from 'node:crypto';
import type {Query} from './postgres-adapter';
import type {Task} from './work-types';
import type {AutomationAction,AutomationSnapshot} from './automation-types';
import {taskCreateInTransaction,taskUpdateInTransaction} from './task-card-server';
import {commentInTransaction} from './comment-server';
import {readTaskMetadata} from './task-metadata-server';
import {resolveAutomationDate} from './automation-plan';
import {instantParts} from './task-schedule';
import {recordActivity,WorkError} from './work-server';
import {nextAutomationAssignee} from './automation-rotation';
import type {AutomationVariableContext,AutomationVariableTask} from './automation-variables';
import {lockTaskTimers,timerAutomationCommandInTransaction} from './task-timer-server';
import {currentTaskTimer} from './task-timer-clock';
import {lockTimeTracking} from './time-tracking-lock';
import {timeTrackingInTransaction} from './time-tracking-server';
import {automationProjectFields} from './automation-validation';
import {validEstimateValue,timeFieldIds} from './time-fields';

export type AutomationActionContext={root:string;rule:string;project:string;sourceProject?:string;task:string;owner:string;timeZone:string;at:string;variables?:AutomationVariableContext;rich?:Partial<Record<'text'|'description',string>>};
export type AutomationActionResult={id:string;type:AutomationAction['type'];changed:boolean;task?:string;comment?:string;project?:string};
// Stable across retries and sibling events from one causal change; action IDs are unique within a rule.
export function automationObjectId(context:Pick<AutomationActionContext,'root'|'rule'|'task'>,action:string){
 const bytes=createHash('sha256').update(JSON.stringify([context.root,context.rule,context.task,action])).digest().subarray(0,16);
 bytes[6]=(bytes[6]&15)|0x50;bytes[8]=(bytes[8]&63)|0x80;
 const hex=bytes.toString('hex');return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}
async function task(q:Query,id:string){
 const t=(await q('SELECT * FROM work.tasks WHERE id=$1 FOR UPDATE',[id])).rows[0] as Task|undefined;
 if(!t||t.deleted)throw new WorkError('Задача правила не найдена.',404);return t;
}
async function membership(q:Query,project:string,section?:string){
 const rows=await q('SELECT s.id FROM work.sections s JOIN work.projects p ON p.id=s.project_id WHERE p.id=$1 AND p.archived=0 AND ($2::text IS NULL OR s.id=$2) ORDER BY s.position,s.id LIMIT 1 FOR SHARE OF p,s',[project,section||null]);
 if(!rows.rows.length)throw new WorkError('Проект или раздел действия недоступен.');return String(rows.rows[0].id);
}
async function update(q:Query,t:Task,patch:Record<string,unknown>,owner:string){
 await taskUpdateInTransaction(q,{id:t.id,version:t.version,...patch},owner);
}
export async function executeAutomationActions(q:Query,actions:AutomationAction[],context:AutomationActionContext):Promise<AutomationActionResult[]>{
 await q('SELECT pg_advisory_xact_lock_shared(73526505)',[]);
 await lockTaskTimers(q);
 await lockTimeTracking(q);
 // Match task-card graph/tree lock order before locking any task row. All callbacks use the caller's transaction.
 await q('SELECT pg_advisory_xact_lock(73526503)',[]);await q('SELECT pg_advisory_xact_lock(73526502)',[]);
 if(!(await q('SELECT id FROM work.members WHERE id=$1',[context.owner])).rows.length)throw new WorkError('Владелец правила не найден.');
 const results:AutomationActionResult[]=[];
 for(const action of actions){
  const t=await task(q,context.task),meta=(await readTaskMetadata(q,[t])).get(t.id)||{};
  const targetDateTask:AutomationVariableTask={id:t.id,title:t.title,description:t.description,created:t.created,values:{due:t.due,start:meta.start||null},schedule:{dueAt:meta.dueAt||null,startAt:meta.startAt||null}};
  const result:AutomationActionResult={id:action.id,type:action.type,changed:false};
  let patch:Record<string,unknown>|undefined;
  switch(action.type){
   case 'timer':{
    const before=await currentTaskTimer(q,t.id,action.field);
    await timerAutomationCommandInTransaction(q,{task:t.id,field:action.field,project:context.project,operation:action.operation,duration:action.duration,timeZone:context.timeZone,requestId:automationObjectId(context,action.id)},context.owner);
    const after=await currentTaskTimer(q,t.id,action.field);result.changed=before?.timer.version!==after?.timer.version;break;
   }
   case 'assign':{const member=action.mode==='round-robin'?await nextAutomationAssignee(q,action,context):action.member;if(t.assignee!==member)patch={assignee:member};break;}
   case 'complete':if(Boolean(t.completed)!==action.completed)patch={completed:action.completed?1:0};break;
   case 'title':if(t.title!==action.text)patch={title:action.text};break;
   case 'description':if(t.description!==action.text||(context.rich?.text?meta.descriptionHtml!==context.rich.text:!!meta.descriptionHtml))patch=context.rich?.text?{descriptionHtml:context.rich.text}:{description:action.text};break;
   case 'kind':if((meta.kind||'default_task')!==action.kind)patch={kind:action.kind,...(action.kind==='approval'?{approval:'pending'}:{})};break;
   case 'approval':
    if(meta.kind!=='approval')throw new WorkError('Статус согласования применим только к задаче-согласованию.');
    if((meta.approval||'pending')!==action.status)patch={approval:action.status};break;
   case 'field':{
    if(action.field==='priority'){if(t.priority!==action.value)patch={priority:action.value};}
    else if(action.field.startsWith('custom:')){
     const id=action.field.slice(7),field=id===timeFieldIds.actual||id===timeFieldIds.estimated?(await automationProjectFields(q,context.project)).find(f=>f.id===id):undefined;
     if(field?.timeKind){
      if(field.timeKind!=='estimated'||field.readOnly||!validEstimateValue(action.value))throw new WorkError('Можно изменить только оценку времени: целые минуты или пустое значение.');
      const previous=(await q('SELECT minutes,version FROM work.time_estimates WHERE task_id=$1',[t.id])).rows[0],minutes=previous?.minutes===undefined||previous.minutes===null?null:Number(previous.minutes);
      if(minutes!==action.value){await timeTrackingInTransaction(q,{operation:'estimate.set',task:t.id,minutes:action.value,version:Number(previous?.version||0),requestId:automationObjectId(context,action.id)},context.owner,'admin');result.changed=true;}
     }else if(JSON.stringify(meta.customValues?.[id]??null)!==JSON.stringify(action.value))patch={customValues:{[id]:action.value}};
    }
    else throw new WorkError('Поле этого действия не поддерживается.');break;
   }
   case 'collaborators':{
    const before=meta.collaborators||[],members=action.mode==='add'?[...new Set([...before,...action.members])]:before.filter(id=>!action.members.includes(id));
    if(JSON.stringify([...before].sort())!==JSON.stringify([...members].sort()))patch={collaborators:members};break;
   }
   case 'date':{
    if(action.dates){
     const values=await automationDateRangePatch(q,action.dates,{...(context.variables||{at:context.at,timeZone:context.timeZone}),target:targetDateTask},context.sourceProject||context.variables?.project.id||context.project,meta);
     if(Object.entries(values).some(([key,value])=>value!==(key==='due'?t.due:(meta as Record<string,unknown>)[key]??null)))patch=values;
     break;
    }
    if(!action.field)throw new WorkError('Выберите изменяемую дату.');
    const snapshot:AutomationSnapshot={id:t.id,parent:t.parent_id,deleted:false,values:{due:t.due,start:meta.start||null}};
    const date=resolveAutomationDate(action,snapshot,context.at,context.timeZone),before=action.field==='due'?t.due:meta.start||null;
    const previousTime=action.field==='due'?meta.dueTime:meta.startTime;
    if(before!==date||action.time!==undefined&&(previousTime!==action.time||!!action.time&&meta.timeZone!==context.timeZone))patch=action.field==='due'?{due:date,...(action.time!==undefined?{dueTime:action.time,...(action.time?{timeZone:context.timeZone}:{})}:{}),...(!date?{start:null,startTime:null,dueTime:null}:{})}:{start:date,...(action.time!==undefined?{startTime:action.time,...(action.time?{timeZone:context.timeZone}:{})}:{}),...(!date?{startTime:null}:{})};
    // One stored zone covers both endpoints. Preserve the opposite instant when the rule sets a clock in another zone.
    const opposite=action.field==='due'?meta.startAt:meta.dueAt;
    if(patch&&action.time&&opposite&&meta.timeZone!==context.timeZone){const parts=instantParts(opposite,context.timeZone);Object.assign(patch,action.field==='due'?{start:parts.date,startTime:parts.time}:{due:parts.date,dueTime:parts.time});}
    break;
   }
   case 'move-section':case 'add-project':{
    const project=action.type==='move-section'?context.project:action.project,section=await membership(q,project,action.section);
    const before=(await q('SELECT section_id FROM work.task_projects WHERE task_id=$1 AND project_id=$2',[t.id,project])).rows[0];
    if(action.type==='move-section'&&!before)throw new WorkError('Задача уже убрана из проекта правила.');
    if(before?.section_id!==section){
     await q('INSERT INTO work.task_projects(task_id,project_id,section_id) VALUES($1,$2,$3) ON CONFLICT(task_id,project_id) DO UPDATE SET section_id=excluded.section_id',[t.id,project,section]);
     await q('UPDATE work.tasks SET version=version+1,updated=$2 WHERE id=$1',[t.id,new Date().toISOString()]);
     await recordActivity(q,t.id,context.owner,before?'Задача перенесена в другой раздел':'Задача добавлена в проект');result.changed=true;
    }break;
   }
   case 'remove-project':{
    const removed=await q('DELETE FROM work.task_projects WHERE task_id=$1 AND project_id=$2 RETURNING project_id',[t.id,action.project]);
    if(removed.rows.length){await q('UPDATE work.tasks SET version=version+1,updated=$2 WHERE id=$1',[t.id,new Date().toISOString()]);await recordActivity(q,t.id,context.owner,'Задача убрана из проекта');result.changed=true;}break;
   }
   case 'comment':{
    const id=automationObjectId(context,action.id),exists=(await q('SELECT id FROM work.comments WHERE id=$1',[id])).rows.length>0;
    await commentInTransaction(q,'comment.create',{id,task_id:t.id,body:action.text,...(context.rich?.text?{html:context.rich.text}:{})},context.owner);result.changed=!exists;result.comment=id;break;
   }
   case 'create-task':{
    await membership(q,action.project,action.section);
    const created=await taskCreateInTransaction(q,{id:automationObjectId(context,action.id),title:action.title,description:action.description,...(context.rich?.description?{descriptionHtml:context.rich.description}:{}),assignee:action.assignee,...await automationCreatedSchedule(q,action,context,targetDateTask),parent_id:action.subtask?t.id:null,kind:action.kind,...(action.kind==='approval'?{approval:'pending'}:{}),project_id:action.project,section_id:action.section},context.owner);
    result.changed=created.created;result.task=created.id;break;
   }
  }
  if(patch){await update(q,t,patch,context.owner);result.changed=true;}
  results.push(result);
 }
 return results;
}
