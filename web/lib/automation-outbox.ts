import {lockTimeTracking} from './time-tracking-lock';
import type {Query,Transaction} from './postgres-adapter';
import {lockTaskTimers} from './task-timer-server';
export type AutomationQueueItem={id:string;task_id:string|null;entity:string;operation:string;project_ids:string[];before_row:Record<string,unknown>|null;after_row:Record<string,unknown>|null;root_id:string;trace:string[];actor:string|null;occurred_at:Date;attempts:number;context:Record<string,unknown>|null};
export type AutomationConsumer=(q:Query,event:AutomationQueueItem)=>Promise<void|{retryError?:string}>;
// The consumer and acknowledgement share a transaction. A crashed process leaves the event pending.
// Consumer must use this query, never an independent database transaction, for every action/receipt.
export async function consumeAutomationEvent(transaction:Transaction,consume:AutomationConsumer){
 return transaction(async q=>{
  // Actions share the task graph lock. Serialize queue claims before taking rows,
  // so two service instances cannot invert events from the same causal change.
  // A contender yields immediately; it never holds a later event while waiting.
  if(!(await q('SELECT pg_try_advisory_xact_lock(73526510) AS acquired',[])).rows[0]?.acquired)return false;
  await q('SELECT pg_advisory_xact_lock_shared(73526505)',[]);
  await lockTaskTimers(q);await lockTimeTracking(q);
  const event=(await q('SELECT * FROM work.automation_events WHERE processed_at IS NULL AND available_at<=now() ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED',[])).rows[0] as AutomationQueueItem|undefined;
  if(!event)return false;
  await q('SAVEPOINT automation_execution',[]);
  try{
   await q("SELECT set_config('work.automation_root',$1,true),set_config('work.automation_trace',$2,true),set_config('work.actor',$3,true)",[event.root_id,JSON.stringify(event.trace),event.actor||'']);
   const result=await consume(q,event);
   if(result?.retryError)await retry(q,event,result.retryError);
   else await q('UPDATE work.automation_events SET processed_at=now(),attempts=attempts+1,error=NULL WHERE id=$1',[event.id]);
  }catch(error){
   await q('ROLLBACK TO SAVEPOINT automation_execution',[]);
   // Bounded retry. Preserve a visible terminal failure for the history interface.
   await retry(q,event,error instanceof Error?error.message:'Ошибка выполнения правила.');
  }
  return true;
 });
}
async function retry(q:Query,event:AutomationQueueItem,error:string){
 const attempts=event.attempts+1,delay=Math.min(300,2**attempts);
 await q("UPDATE work.automation_events SET attempts=$2,error=$3,available_at=now()+($4::text||' seconds')::interval,processed_at=CASE WHEN $2>=5 THEN now() ELSE NULL END WHERE id=$1",[event.id,attempts,error.slice(0,2000),delay]);
}
export async function setAutomationTrace(q:Query,root:string,trace:string[],actor:string){
 if(trace.length>50||new Set(trace).size!==trace.length)throw Error('Зацикливание правил остановлено.');
 await q("SELECT set_config('work.automation_root',$1,true),set_config('work.automation_trace',$2,true),set_config('work.actor',$3,true)",[root,JSON.stringify(trace),actor]);
}
