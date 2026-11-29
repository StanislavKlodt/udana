import type {Query} from './postgres-adapter';
import type {Task,Link} from './work-types';
import type {AutomationEvent,AutomationSnapshot,AutomationCondition} from './automation-types';
import {applyAutomationTaskFacts} from './automation-task-facts';
import {applyAutomationFormulaConditions} from './automation-formula-values';
import type {AutomationQueueItem} from './automation-outbox';
import {taskDetails} from './task-details';
import {mergeTaskMetadata,readTaskMetadata} from './task-metadata-server';
import {automationTaskSnapshot as snapshot} from './automation-task-snapshot';
import {readTimeValues,timeCustomValues,type TrackingValues} from './time-tracking-values';

type Capture={task:Task;extras:string|null;links:Link[];source:Record<string,unknown>;members:{source_id:string;member_id:string}[]};
export function metadataFromAutomationContext(context:Record<string,unknown>){
 const c=context as unknown as Capture;
 if(!c.task?.id||!Array.isArray(c.links)||!Array.isArray(c.members)||!c.source)throw Error('У события отсутствует сохранённый снимок задачи.');
 const imported=taskDetails([c.task],[{object_id:c.task.id,payload:JSON.stringify(c.source)}],c.members,[],[])[c.task.id];
 const native=c.extras?JSON.parse(c.extras):{},meta=mergeTaskMetadata(imported,native),time=context.time as TrackingValues|undefined;
 if(context.ids&&typeof context.ids==='object'&&!Array.isArray(context.ids))meta.customValues={...meta.customValues,...context.ids as Record<string,string|null>};
 return time?{...meta,customValues:{...meta.customValues,...timeCustomValues(time)}}:meta;
}
export function snapshotFromAutomationContext(context:Record<string,unknown>,project:string):AutomationSnapshot{
 const c=context as unknown as Capture,meta=metadataFromAutomationContext(context);
 return snapshot(c.task,meta,c.links,project);
}
function beforeContext(event:AutomationQueueItem){
 if(!event.context)throw Error('У события отсутствует сохранённый снимок задачи.');
 const context=structuredClone(event.context) as unknown as Capture;
 if(event.entity==='tasks'){
  if(!event.before_row)return null;
  context.task=event.before_row as unknown as Task;
 }else if(event.entity==='task_time')(context as unknown as Record<string,unknown>).time=event.before_row?.time;
 else if(event.entity==='task_extras')context.extras=event.before_row?.payload as string||null;
 else if(event.entity==='task_projects'){
  const row=event.after_row||event.before_row;
  context.links=context.links.filter(l=>l.project_id!==row?.project_id);
  if(event.before_row)context.links.push(event.before_row as unknown as Link);
 }
 return context as unknown as Record<string,unknown>;
}
// Several writes make one change (task, membership, extras). Use that transaction's
// first/last snapshots, never the present-day metadata to reconstruct an old event.
export async function normalizeAutomationEvent(q:Query,event:AutomationQueueItem,project:string):Promise<AutomationEvent>{
 const batch=(await q("SELECT * FROM work.automation_events WHERE root_id=$1 AND task_id=$2 AND trace=$3::jsonb AND context IS NOT NULL AND (entity=$4 OR $4 NOT IN ('task_unblocked','subtasks_status') AND entity NOT IN ('task_unblocked','subtasks_status')) ORDER BY id",[event.root_id,event.task_id,JSON.stringify(event.trace),event.entity])).rows as AutomationQueueItem[];
 if(!batch.length)throw Error('Не найден сохранённый снимок события.');
 const first=batch[0],last=batch[batch.length-1],before=beforeContext(first);
 let kind:AutomationEvent['kind']='changed';
 if(event.entity==='task_projects'&&event.operation==='INSERT'&&event.after_row?.project_id===project)kind='added';
 else if(event.entity==='comments'&&event.operation==='INSERT')kind='comment-added';
 else if(event.entity==='task_files'&&event.operation==='INSERT')kind='attachment-added';
 else if(event.entity==='tasks'&&event.operation==='INSERT')kind='added';
 else if(event.operation==='MANUAL')kind='manual';
 else if(event.operation==='CLOCK')kind='clock';
 else if(event.operation==='WEBHOOK')kind='webhook';
 else if(event.operation==='SCHEDULE')kind='scheduled';
 else if(event.operation==='TIMER')kind='timer-expired';
 else if(event.entity==='task_unblocked')kind='unblocked';
 else if(event.entity==='subtasks_status')kind='subtasks-completed';
 const details=event.after_row||{};
 const prior=before?snapshotFromAutomationContext(before,project):null,after=snapshotFromAutomationContext(last.context!,project);
 if(event.entity==='task_timer')after.timer=last.after_row?.timer as AutomationSnapshot['timer'];
 if(['task_unblocked','subtasks_status'].includes(event.entity)){
  if(prior)prior.relations=first.before_row as AutomationSnapshot['relations'];
  after.relations=last.after_row as AutomationSnapshot['relations'];
  if(event.entity==='subtasks_status'&&after.relations)after.relations={...after.relations,subtaskStatusChanged:batch.some(row=>row.after_row?.subtaskStatusChanged===true)};
 }
 return {id:String(event.id),project,kind,before:prior,after,at:new Date(event.occurred_at).toISOString(),trace:event.trace,...(typeof details.previousAt==='string'?{previousAt:details.previousAt}:{}),...(typeof details.ruleId==='string'?{ruleId:details.ruleId}:{}),...(typeof details.clockTriggerId==='string'?{clockTriggerId:details.clockTriggerId}:{}),...(typeof details.webhookTriggerId==='string'?{webhookTriggerId:details.webhookTriggerId}:{})};
}
export async function readAutomationSnapshot(q:Query,id:string,project:string,relations=false,conditions:AutomationCondition[]=[],at=new Date().toISOString()){
 const t=(await q('SELECT * FROM work.tasks WHERE id=$1 FOR UPDATE',[id])).rows[0] as Task|undefined;if(!t)return null;
 const meta=(await readTaskMetadata(q,[t])).get(id)||{},links=(await q('SELECT task_id,project_id,section_id FROM work.task_projects WHERE task_id=$1',[id])).rows as Link[];
 const time=(await readTimeValues(q,[id])).get(id),result=snapshot(t,time?{...meta,customValues:{...meta.customValues,...timeCustomValues(time)}}:meta,links,project);
 if(relations)result.relations=(await q('SELECT work.automation_relationship_state($1) state',[id])).rows[0].state as AutomationSnapshot['relations'];
 const facts=await applyAutomationTaskFacts(q,[result],conditions);
 return (await applyAutomationFormulaConditions(q,facts,conditions,project,at))[0];
}
