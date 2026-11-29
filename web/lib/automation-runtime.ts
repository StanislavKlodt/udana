import {Pool} from 'pg';
import type {Transaction} from './postgres-adapter';
import {consumeAutomationEvent} from './automation-outbox';
import {executeAutomationEvent} from './automation-execution';
import {enqueueAutomationClock} from './automation-clock';
import {enqueueAutomationSchedules} from './automation-schedule-server';
import {enqueueTaskTimerExpirations} from './task-timer-clock';

export type RuntimeStatus={pid:number;startedAt:string;updatedAt:string;state:'starting'|'running'|'retrying'|'stopping'|'stopped';processed:number;failures:number;lastEventAt:string|null;pending:number|null;terminalErrors:number|null;lastErrorCode:string|null};
type Options={connectionString:string;signal:AbortSignal;intervalMs?:number;onStatus?:(status:RuntimeStatus)=>Promise<void>;onLog?:(message:string)=>void;ca?:string};
// Database details and event content never enter the service log or heartbeat file.
function errorCode(error:unknown){const code=(error as {code?:unknown})?.code;return typeof code==='string'&&/^[A-Z0-9_]{2,40}$/.test(code)?code:'WORKER_ERROR';}
function pause(ms:number,signal:AbortSignal){return new Promise<void>(resolve=>{if(signal.aborted)return resolve();const done=()=>{clearTimeout(timer);signal.removeEventListener('abort',done);resolve();};const timer=setTimeout(done,ms);signal.addEventListener('abort',done,{once:true});});}
export async function runAutomationRuntime(options:Options){
 const interval=options.intervalMs??1000;
 if(!Number.isInteger(interval)||interval<100||interval>60000)throw Error('Invalid worker interval');
 const url=new URL(options.connectionString),local=['localhost','127.0.0.1','::1','[::1]'].includes(url.hostname);
 const pool=new Pool({connectionString:options.connectionString,max:1,application_name:'work-automation',connectionTimeoutMillis:5000,idleTimeoutMillis:30000,statement_timeout:25000,lock_timeout:5000,idle_in_transaction_session_timeout:30000,ssl:local?false:{rejectUnauthorized:true,...(options.ca?{ca:options.ca}:{})}});
 const status:RuntimeStatus={pid:process.pid,startedAt:new Date().toISOString(),updatedAt:new Date().toISOString(),state:'starting',processed:0,failures:0,lastEventAt:null,pending:null,terminalErrors:null,lastErrorCode:null};
 let failures=0,lastHeartbeat=0;
 pool.on('error',error=>{status.lastErrorCode=errorCode(error);options.onLog?.('Automation idle connection interrupted: '+status.lastErrorCode);});
 const heartbeat=async(force=false)=>{if(!force&&Date.now()-lastHeartbeat<10000)return;lastHeartbeat=Date.now();status.updatedAt=new Date().toISOString();await options.onStatus?.({...status});};
 const transaction:Transaction=async run=>{
  const client=await pool.connect();let broken=false;
  try{await client.query('BEGIN');const result=await run(async(sql,values)=>{const r=await client.query(sql,values);return {rows:r.rows,rowCount:r.rowCount};});await client.query('COMMIT');return result;}
  catch(error){try{await client.query('ROLLBACK');}catch{broken=true;}throw error;}
  finally{client.release(broken);}
 };
 try{
  await heartbeat(true);options.onLog?.('Automation worker started');
  while(!options.signal.aborted){
   try{
    await enqueueTaskTimerExpirations(transaction);
    await enqueueAutomationClock(transaction);
    await enqueueAutomationSchedules(transaction);
    let processed=0;
    // A bounded burst yields to web requests; a signal waits only for the current transaction.
    while(processed<25&&!options.signal.aborted){
     const consumed=await consumeAutomationEvent(transaction,executeAutomationEvent);if(!consumed)break;
     processed++;status.processed++;status.lastEventAt=new Date().toISOString();
    }
    const changed=status.state!=='running';
    if(changed||Date.now()-lastHeartbeat>=10000){const counts=(await pool.query("SELECT (SELECT count(*)::integer FROM work.automation_events WHERE processed_at IS NULL) pending,(SELECT count(*)::integer FROM work.automation_events WHERE processed_at IS NOT NULL AND error IS NOT NULL) errors")).rows[0];status.pending=counts.pending;status.terminalErrors=counts.errors;}
    status.state='running';status.lastErrorCode=null;failures=0;await heartbeat(changed);
    await pause(processed===25?100:interval,options.signal);
   }catch(error){
    status.state='retrying';status.failures++;status.lastErrorCode=errorCode(error);failures++;
    options.onLog?.('Automation worker retry: '+status.lastErrorCode);await heartbeat(true);
    await pause(Math.min(30000,1000*2**Math.min(failures-1,5)),options.signal);
   }
  }
  status.state='stopping';await heartbeat(true);
 }finally{
  await pool.end();status.state='stopped';await heartbeat(true);options.onLog?.('Automation worker stopped');
 }
 return status;
}
