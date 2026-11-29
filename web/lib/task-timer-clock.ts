import {randomUUID} from 'node:crypto';
import type {Query,Transaction} from './postgres-adapter';
import {readTimerRecords,type TimerRecord} from './task-timer-server';
import {timerView} from './task-timer';
import {readProjectFields} from './custom-fields';
import {recordActivity} from './work-server';
export async function enqueueTaskTimerExpirations(transaction:Transaction,options:{now?:string;limit?:number}={}){
 const limit=options.limit??100;if(!Number.isInteger(limit)||limit<1||limit>500||options.now&&!Number.isFinite(Date.parse(options.now)))throw Error('Invalid timer scan budget');
 return transaction(async q=>{
  await q('SELECT pg_advisory_xact_lock_shared(73526505)',[]);
  if(!(await q('SELECT pg_try_advisory_xact_lock(73526506) acquired',[])).rows[0]?.acquired)return {scanned:0,queued:0};
  await q('SELECT pg_advisory_xact_lock(73526503)',[]);await q('SELECT pg_advisory_xact_lock(73526502)',[]);
  const now=String((await q('SELECT COALESCE($1::timestamptz,clock_timestamp())::text at',[options.now||null])).rows[0].at);
  const rows=(await q(`SELECT s.key,s.value FROM work.auth_settings s WHERE s.key LIKE 'task-timer:%'
   AND s.value::jsonb->'timer'->>'state' IN ('running','expired') AND (s.value::jsonb->'timer'->>'deadline')::timestamptz<=$1::timestamptz
   AND NOT EXISTS(SELECT 1 FROM work.auth_settings receipt WHERE receipt.key='timer-expiry:'||(s.value::jsonb->>'task')||':'||(s.value::jsonb->>'field')||':'||(s.value::jsonb->'timer'->>'generation'))
   ORDER BY (s.value::jsonb->'timer'->>'deadline')::timestamptz,s.key LIMIT $2`,[now,limit])).rows as {key:string;value:string}[];
  if(!rows.length)return {scanned:0,queued:0};
  const sources=(await q("SELECT object_id,payload FROM work.asana_sources WHERE kind='project'",[])).rows as {object_id:string;payload:string}[];
  const settings=(await q("SELECT key,value FROM work.auth_settings WHERE key LIKE 'project-fields:%' OR key LIKE 'field-definition:%'",[])).rows as {key:string;value:string}[];
  const fields=readProjectFields(sources,settings);let queued=0;
  for(const record of readTimerRecords(rows)){
   if(timerView(record.timer,now).state!=='expired')continue;
   const key='task-timer:'+record.task+':'+record.field;
   const timer=record.timer.state==='expired'?record.timer:{...record.timer,state:'expired' as const,remaining:0,version:record.timer.version+1};
   await q('UPDATE work.auth_settings SET value=$2 WHERE key=$1',[key,JSON.stringify({...record,timer})]);
   const task=(await q('SELECT t.id FROM work.tasks t JOIN work.task_projects tp ON tp.task_id=t.id JOIN work.projects p ON p.id=tp.project_id WHERE t.id=$1 AND t.deleted=0 AND tp.project_id=$2 AND p.archived=0 FOR UPDATE OF t',[record.task,record.project])).rows[0];
   const available=fields[record.project]?.some(f=>f.id===record.field&&f.type==='timer');
   const receipt='timer-expiry:'+record.task+':'+record.field+':'+timer.generation;
   if(task&&available){
    const context=(await q('SELECT work.automation_context($1) context',[record.task])).rows[0].context;
    const details={timer:{field:record.field,generation:timer.generation,state:'expired',deadline:timer.deadline}};
    const result=await q(`INSERT INTO work.automation_events(task_id,entity,operation,project_ids,after_row,actor,context,root_id,request_key,occurred_at)
     VALUES($1,'task_timer','TIMER',$2::text[],$3::jsonb,$4,$5::jsonb,$6,$7,$8::timestamptz) ON CONFLICT(request_key) DO NOTHING`,[record.task,[record.project],JSON.stringify(details),timer.updatedBy,JSON.stringify(context),randomUUID(),receipt,timer.deadline]);
    queued+=result.rowCount||0;
    await recordActivity(q,record.task,timer.updatedBy,(fields[record.project].find(f=>f.id===record.field)?.name||'Таймер')+': таймер истёк',[]);
   }
   await q('INSERT INTO work.auth_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO NOTHING',[receipt,JSON.stringify({generation:timer.generation,at:timer.deadline,skipped:!task||!available})]);
  }
  return {scanned:rows.length,queued};
 });
}
export async function currentTaskTimer(q:Query,task:string,field:string){
 const rows=(await q('SELECT key,value FROM work.auth_settings WHERE key=$1',['task-timer:'+task+':'+field])).rows as {key:string;value:string}[];
 return readTimerRecords(rows)[0] as TimerRecord|undefined;
}
