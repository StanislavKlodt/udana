import {randomUUID} from 'node:crypto';
import type {Transaction} from './postgres-adapter';
import {automationDefinitionSchema,type AutomationEvent} from './automation-types';
import {automationDateBoundary} from './automation-plan';
import {snapshotFromAutomationContext} from './automation-snapshots';

export const clockTriggerTypes=['due-approaching','overdue','start-approaching','start-passed'];
type Options={now?:string;limit?:number;intervalSeconds?:number};
// A fixed window and task cursor commit with its events. Restart resumes the same
// page; multiple workers cannot claim different windows of the same rule.
export async function enqueueAutomationClock(transaction:Transaction,options:Options={}){
 const limit=options.limit??100,interval=options.intervalSeconds??60;
 if(!Number.isInteger(limit)||limit<1||limit>500||!Number.isInteger(interval)||interval<1||interval>3600)throw Error('Invalid clock scan budget');
 if(options.now&&!Number.isFinite(Date.parse(options.now)))throw Error('Invalid clock time');
 return transaction(async q=>{
  if(!(await q('SELECT pg_try_advisory_xact_lock(73526507) AS acquired',[])).rows[0]?.acquired)return {scanned:0,queued:0,more:false};
  await q('SELECT pg_advisory_xact_lock_shared(73526505)',[]);
  await q('SELECT pg_advisory_xact_lock(73526503)',[]);await q('SELECT pg_advisory_xact_lock(73526502)',[]);
  const now=String((await q('SELECT COALESCE($1::timestamptz,clock_timestamp())::text AS at',[options.now||null])).rows[0].at);
  const row=(await q(`SELECT r.*,r.activated_at::text activation,s.observed_until::text observed,s.window_until::text until,s.task_cursor,
    s.rule_version state_version,s.activated_at::text state_activation
    FROM work.project_rules r JOIN work.projects p ON p.id=r.project_id JOIN work.accounts a ON a.id=r.owner
    LEFT JOIN work.automation_clock_state s ON s.rule_id=r.id
    WHERE r.enabled AND NOT r.deleted AND r.published IS NOT NULL AND r.activated_at<=$1::timestamptz AND p.archived=0 AND a.active=1
    AND EXISTS(SELECT 1 FROM jsonb_array_elements(r.published->'triggers') t WHERE t->>'type'=ANY($2::text[]))
    AND (s.rule_id IS NULL OR s.rule_version<>r.published_version OR s.activated_at<>r.activated_at OR s.window_until IS NOT NULL OR s.checked_at<=$1::timestamptz-($3::text||' seconds')::interval)
    ORDER BY s.checked_at NULLS FIRST,r.id LIMIT 1 FOR SHARE OF r`,[now,clockTriggerTypes,interval])).rows[0];
  if(!row)return {scanned:0,queued:0,more:false};
  const rule=automationDefinitionSchema.parse(row.published),reset=row.state_version!==row.published_version||row.state_activation!==row.activation;
  const previous=reset?String(row.activation):String(row.observed),until=reset||!row.until?now:String(row.until),cursor=reset?'':String(row.task_cursor||'');
  if(Date.parse(until)<=Date.parse(previous))return {scanned:0,queued:0,more:false};
  // Graph locks precede rule rows, matching publication and the event consumer.
  const tasks=(await q(`SELECT t.id,work.automation_context(t.id) AS context FROM work.tasks t
    JOIN work.task_projects tp ON tp.task_id=t.id WHERE tp.project_id=$1 AND t.id>$2 AND t.deleted=0 AND t.completed=0 AND t.parent_id IS NULL
    ORDER BY t.id LIMIT $3 FOR SHARE OF t`,[row.project_id,cursor,limit+1])).rows;
  let queued=0;
  for(const task of tasks.slice(0,limit)){
   const context=task.context as Record<string,unknown>,snapshot=snapshotFromAutomationContext(context,String(row.project_id));
   const event:AutomationEvent={id:'clock',project:String(row.project_id),kind:'clock',before:null,after:snapshot,at:until,previousAt:previous,trace:[]};
   const revisions=new Map<string,Record<string,unknown>|undefined>();
   const created=Date.parse(String((context.task as {created:string}).created));
   const seen=new Set<number>();
   for(const trigger of rule.triggers.filter(t=>clockTriggerTypes.includes(t.type))){
    const boundary=automationDateBoundary(trigger,event,rule.timeZone);
    if(boundary===null||seen.has(boundary)||boundary<=Date.parse(previous)||boundary>Date.parse(until)||created>boundary)continue;
    const field=trigger.type==='overdue'||trigger.type==='due-approaching'?'due':'start';
    if(!revisions.has(field))revisions.set(field,(await q(`SELECT id::text,occurred_at::text FROM work.automation_events WHERE task_id=$1 AND (
      entity='tasks' AND (operation='INSERT' OR $3='due' AND before_row->'due' IS DISTINCT FROM after_row->'due')
      OR entity='task_extras' AND ((before_row->>'payload')::jsonb->$3 IS DISTINCT FROM (after_row->>'payload')::jsonb->$3
        OR (before_row->>'payload')::jsonb->($3||'At') IS DISTINCT FROM (after_row->>'payload')::jsonb->($3||'At'))
      OR entity='task_projects' AND operation='INSERT' AND after_row->>'project_id'=$2
     ) ORDER BY id DESC LIMIT 1`,[task.id,row.project_id,field])).rows[0]);
    const revision=revisions.get(field);
    if(revision&&Date.parse(String(revision.occurred_at))>boundary)continue;
    seen.add(boundary);
    const at=new Date(boundary).toISOString(),before=new Date(boundary-1).toISOString();
    const key=['clock',row.id,row.published_version,trigger.id,task.id,boundary,revision?.id||'initial'].join(':');
    const inserted=await q(`INSERT INTO work.automation_events(task_id,entity,operation,project_ids,after_row,actor,context,root_id,request_key,occurred_at)
      VALUES($1,'clock','CLOCK',$2::text[],$3::jsonb,$4,$5::jsonb,$6,$7,$8::timestamptz) ON CONFLICT(request_key) DO NOTHING`,
     [task.id,[row.project_id],JSON.stringify({ruleId:row.id,ruleVersion:row.published_version,clockTriggerId:trigger.id,previousAt:before}),row.owner,JSON.stringify(context),randomUUID(),key,at]);
    queued+=inserted.rowCount||0;
   }
  }
  const more=tasks.length>limit,nextCursor=more?String(tasks[limit-1].id):'';
  await q(`INSERT INTO work.automation_clock_state(rule_id,rule_version,activated_at,observed_until,window_until,task_cursor,checked_at)
    VALUES($1,$2,$3::timestamptz,$4::timestamptz,$5::timestamptz,$6,$7::timestamptz)
    ON CONFLICT(rule_id) DO UPDATE SET rule_version=excluded.rule_version,activated_at=excluded.activated_at,observed_until=excluded.observed_until,window_until=excluded.window_until,task_cursor=excluded.task_cursor,checked_at=excluded.checked_at`,
   [row.id,row.published_version,row.activation,more?previous:until,more?until:null,nextCursor,now]);
  return {scanned:Math.min(limit,tasks.length),queued,more};
 });
}
