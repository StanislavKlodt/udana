import {automationActionNeedsVariables} from './automation-date-types';
import type {Query} from './postgres-adapter';
import type {AutomationQueueItem} from './automation-outbox';
import {setAutomationTrace} from './automation-outbox';
import {automationDefinitionSchema,type AutomationEvent,type AutomationSnapshot} from './automation-types';
import {automationProjectSnapshot} from './automation-project-actions';
import {planAutomation} from './automation-plan';
import {executeScopedAutomationActions} from './automation-scoped-actions';
import {validateAutomationDefinition} from './automation-validation';
import {automationVariableContext} from './automation-variable-context';

export async function executeAutomationScheduleEvent(q:Query,event:AutomationQueueItem){
 if(event.task_id!==null||event.entity!=='project_schedule'||event.project_ids.length!==1)throw Error('Invalid project schedule event');
 const rule=(await q(`SELECT r.id,r.project_id,r.owner,r.published,r.published_version FROM work.project_rules r JOIN work.projects p ON p.id=r.project_id JOIN work.accounts a ON a.id=r.owner
  WHERE r.id=$1 AND r.project_id=$2 AND r.enabled AND NOT r.deleted AND r.activated_at<=(SELECT occurred_at FROM work.automation_events WHERE id=$3)
  AND r.published_version=$4 AND p.archived=0 AND a.active=1 FOR SHARE OF r`,[event.after_row?.ruleId,event.project_ids[0],event.id,event.after_row?.ruleVersion])).rows[0];
 if(!rule)return;
 const previous=(await q('SELECT status FROM work.automation_runs WHERE event_id=$1 AND rule_id=$2',[event.id,rule.id])).rows[0];
 if(previous?.status==='success'||previous?.status==='skipped')return;
 await q('SAVEPOINT schedule_rule',[]);
 try{
  const d=automationDefinitionSchema.parse(rule.published),project=String(rule.project_id);
  const current=await automationProjectSnapshot(q,project),before=event.context?.project as AutomationSnapshot|undefined;
  if(!before||before.id!==project)throw Error('Missing scheduled project snapshot');
  const e:AutomationEvent={id:String(event.id),project,kind:'scheduled',before:null,after:before,at:new Date(event.occurred_at).toISOString(),trace:event.trace,ruleId:String(rule.id)};
  const plan=current?planAutomation(String(rule.id),d,e,current.snapshot):null;
  let actions:unknown[]=[];
  if(plan){await validateAutomationDefinition(q,d,project,String(rule.owner));await setAutomationTrace(q,event.root_id,plan.trace,String(rule.owner));
   const variables=plan.actions.some(automationActionNeedsVariables)?await automationVariableContext(q,event,project,d.timeZone):undefined;
   actions=await executeScopedAutomationActions(q,plan.actions,{root:event.root_id,rule:String(rule.id),project,task:'project:'+project,owner:String(rule.owner),timeZone:d.timeZone,at:e.at,variables});}
  await q('INSERT INTO work.automation_runs(event_id,rule_id,rule_version,status,branch_id,actions) VALUES($1,$2,$3,$4,$5,$6::jsonb) ON CONFLICT(event_id,rule_id) DO UPDATE SET status=excluded.status,branch_id=excluded.branch_id,actions=excluded.actions,error=NULL',[event.id,rule.id,rule.published_version,plan?'success':'skipped',plan?.branch||null,JSON.stringify(actions)]);
 }catch(error){
  await q('ROLLBACK TO SAVEPOINT schedule_rule',[]);
  const message=error instanceof Error?error.message:'Ошибка проектного расписания.';
  await q("INSERT INTO work.automation_runs(event_id,rule_id,rule_version,status,error) VALUES($1,$2,$3,'error',$4) ON CONFLICT(event_id,rule_id) DO UPDATE SET status='error',error=excluded.error",[event.id,rule.id,rule.published_version,message.slice(0,2000)]);
  return {retryError:message};
 }finally{await q('RELEASE SAVEPOINT schedule_rule',[]);}
}
