import {randomUUID} from 'node:crypto';
import type {Transaction} from './postgres-adapter';
import {automationDefinitionSchema} from './automation-types';
import {nextAutomationSchedule} from './automation-schedule';
import {automationProjectSnapshot} from './automation-project-actions';

// One project event per occurrence. No invented task, no fan-out at scheduling
// time. The event and its next UTC checkpoint commit in one transaction.
export async function enqueueAutomationSchedules(transaction:Transaction,options:{now?:string}={}){
 if(options.now&&!Number.isFinite(Date.parse(options.now)))throw Error('Invalid schedule time');
 return transaction(async q=>{
  if(!(await q('SELECT pg_try_advisory_xact_lock(73526506) AS acquired',[])).rows[0]?.acquired)return {queued:0};
  const now=String((await q('SELECT COALESCE($1::timestamptz,clock_timestamp())::text AS at',[options.now||null])).rows[0].at);
  const row=(await q(`SELECT r.*,r.activated_at::text activation,extract(epoch from r.activated_at)::text activation_key,s.rule_version state_version,s.activated_at::text state_activation,s.next_at::text next
   FROM work.project_rules r JOIN work.projects p ON p.id=r.project_id JOIN work.accounts a ON a.id=r.owner
   LEFT JOIN work.automation_schedule_state s ON s.rule_id=r.id
   WHERE r.enabled AND NOT r.deleted AND r.published IS NOT NULL AND r.activated_at<=$1::timestamptz AND p.archived=0 AND a.active=1
   AND r.published->'triggers'->0->>'type'='scheduled'
   AND (s.rule_id IS NULL OR s.rule_version<>r.published_version OR s.activated_at<>r.activated_at OR s.next_at<=$1::timestamptz)
   ORDER BY s.next_at NULLS FIRST,r.id LIMIT 1 FOR SHARE OF r`,[now])).rows[0];
  if(!row)return {queued:0};
  const d=automationDefinitionSchema.parse(row.published),trigger=d.triggers[0],activation=String(row.activation);
  const reset=row.state_version!==row.published_version||row.state_activation!==activation;
  const rawDue=reset?nextAutomationSchedule(trigger.schedule!,d.timeZone,activation,activation):row.next;
  const due=rawDue?new Date(String(rawDue)).toISOString():null,project=String(row.project_id);
  let next=due,queued=0;
  if(due&&Date.parse(due)<=Date.parse(now)){
   const source=await automationProjectSnapshot(q,project);if(!source)throw Error('Scheduled project is missing');
   const key=JSON.stringify(['schedule',row.id,row.published_version,row.activation_key,trigger.id,due]);
   const added=await q(`INSERT INTO work.automation_events(task_id,entity,operation,project_ids,after_row,actor,context,root_id,request_key,occurred_at)
    VALUES(NULL,'project_schedule','SCHEDULE',$1::text[],$2::jsonb,$3,$4::jsonb,$5,$6,$7::timestamptz) ON CONFLICT(request_key) DO NOTHING`,
    [[project],JSON.stringify({ruleId:row.id,ruleVersion:row.published_version,triggerId:trigger.id}),row.owner,JSON.stringify({project:source.snapshot}),randomUUID(),key,due]);
   queued=added.rowCount||0;next=nextAutomationSchedule(trigger.schedule!,d.timeZone,activation,due);
  }
  await q(`INSERT INTO work.automation_schedule_state(rule_id,rule_version,activated_at,next_at,checked_at) VALUES($1,$2,$3::timestamptz,$4::timestamptz,$5::timestamptz)
   ON CONFLICT(rule_id) DO UPDATE SET rule_version=excluded.rule_version,activated_at=excluded.activated_at,next_at=excluded.next_at,checked_at=excluded.checked_at`,[row.id,row.published_version,activation,next,now]);
  return {queued};
 });
}
