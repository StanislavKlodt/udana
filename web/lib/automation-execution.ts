import {lockTimeTracking} from './time-tracking-lock';
import {automationActionNeedsVariables} from './automation-date-types';
import type {Query,Transaction} from './postgres-adapter';
import {automationDefinitionSchema} from './automation-types';
import {planAutomation} from './automation-plan';
import {normalizeAutomationEvent,readAutomationSnapshot} from './automation-snapshots';
import {consumeAutomationEvent,setAutomationTrace,type AutomationQueueItem} from './automation-outbox';
import type {AutomationActionResult} from './automation-actions';
import {executeScopedAutomationActions} from './automation-scoped-actions';
import {executeAutomationScheduleEvent} from './automation-schedule-execution';
import {automationVariableContext} from './automation-variable-context';
import {lockTaskTimers} from './task-timer-server';
import {currentTaskTimer} from './task-timer-clock';

type RuleRow={id:string;project_id:string;owner:string;published:unknown;published_version:number};
async function receipt(q:Query,event:AutomationQueueItem,rule:RuleRow,status:'success'|'error'|'skipped',branch:string|null=null,actions:AutomationActionResult[]=[],error:string|null=null){
 await q('INSERT INTO work.automation_runs(event_id,rule_id,rule_version,status,branch_id,actions,error) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7) ON CONFLICT(event_id,rule_id) DO UPDATE SET rule_version=excluded.rule_version,status=excluded.status,branch_id=excluded.branch_id,actions=excluded.actions,error=excluded.error',[event.id,rule.id,rule.published_version,status,branch,JSON.stringify(actions),error]);
}
export async function executeAutomationEvent(q:Query,event:AutomationQueueItem){
 await q('SELECT pg_advisory_xact_lock_shared(73526505)',[]);
 await lockTaskTimers(q);await lockTimeTracking(q);
 await q('SELECT pg_advisory_xact_lock(73526503)',[]);await q('SELECT pg_advisory_xact_lock(73526502)',[]);
 if(event.operation==='SCHEDULE')return executeAutomationScheduleEvent(q,event);
 if(event.task_id===null)throw Error('Missing task subject');
 // Compare timestamps inside PostgreSQL: the driver's Date truncates microseconds.
 const rules=(await q('SELECT r.id,r.project_id,r.owner,r.published,r.published_version FROM work.project_rules r JOIN work.projects p ON p.id=r.project_id JOIN work.accounts a ON a.id=r.owner WHERE r.project_id=ANY($1::text[]) AND r.enabled AND NOT r.deleted AND r.published IS NOT NULL AND r.activated_at<=(SELECT occurred_at FROM work.automation_events WHERE id=$2) AND p.archived=0 AND a.active=1 ORDER BY r.project_id,r.id FOR SHARE OF r',[event.project_ids,event.id])).rows as RuleRow[];
 let retryError:string|undefined;
 for(const rule of rules){
  const finished=(await q('SELECT status FROM work.automation_runs WHERE event_id=$1 AND rule_id=$2',[event.id,rule.id])).rows[0];
  if(finished?.status==='success'||finished?.status==='skipped')continue;
  await q('SAVEPOINT automation_rule',[]);
  try{
   const definition=automationDefinitionSchema.parse(rule.published);
   const previous=(await q('SELECT event_id FROM work.automation_claims WHERE root_id=$1 AND task_id=$2 AND rule_id=$3',[event.root_id,event.task_id,rule.id])).rows[0];
   const current=await readAutomationSnapshot(q,event.task_id,rule.project_id,['task_unblocked','subtasks_status'].includes(event.entity),[...definition.conditions,...definition.branches.flatMap(b=>b.conditions)],new Date(event.occurred_at).toISOString());
   if(current&&event.entity==='task_timer'){
    const field=(event.after_row?.timer as {field?:string}|undefined)?.field;
    const record=field?await currentTaskTimer(q,event.task_id,field):undefined;
    if(record&&record.project===rule.project_id)current.timer={field:record.field,generation:record.timer.generation,state:record.timer.state,deadline:record.timer.deadline};
   }
   // A task removed since the event must not be acted on by this project's rule.
   const clockVersionValid=!['CLOCK','WEBHOOK'].includes(event.operation)||Number(event.after_row?.ruleVersion)===rule.published_version;
   const plan=clockVersionValid&&!previous&&current?.values.section?planAutomation(rule.id,definition,await normalizeAutomationEvent(q,event,rule.project_id),current):null;
   if(!plan){await receipt(q,event,rule,'skipped');continue;}
   await setAutomationTrace(q,event.root_id,plan.trace,rule.owner);
   const variables=plan.actions.some(automationActionNeedsVariables)?await automationVariableContext(q,event,rule.project_id,definition.timeZone):undefined;
   const actions=await executeScopedAutomationActions(q,plan.actions,{root:event.root_id,rule:rule.id,project:rule.project_id,task:event.task_id,owner:rule.owner,timeZone:definition.timeZone,at:new Date(event.occurred_at).toISOString(),variables});
   await q('INSERT INTO work.automation_claims(root_id,task_id,rule_id,event_id) VALUES($1,$2,$3,$4)',[event.root_id,event.task_id,rule.id,event.id]);
   await receipt(q,event,rule,'success',plan.branch,actions);
  }catch(error){
   await q('ROLLBACK TO SAVEPOINT automation_rule',[]);
   const message=error instanceof Error?error.message.slice(0,2000):'Не удалось выполнить правило.';
   await receipt(q,event,rule,'error',null,[],message);retryError=message;
  }finally{
   await q('RELEASE SAVEPOINT automation_rule',[]);
   await q("SELECT set_config('work.automation_trace',$1,true),set_config('work.actor',$2,true)",[JSON.stringify(event.trace),event.actor||'']);
  }
 }
 // Successful rules commit even when another rule fails. Their claims prevent duplicate
 // comments/tasks on retry, while each failing rule rolls back all its own actions.
 return {retryError};
}
export async function runAutomationQueue(transaction:Transaction,limit=50){
 if(!Number.isInteger(limit)||limit<1||limit>500)throw Error('Неверный размер обхода очереди.');
 let count=0;while(count<limit&&await consumeAutomationEvent(transaction,executeAutomationEvent))count++;
 return count;
}
