import {Pool,type PoolClient} from 'pg';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {WorkError} from './database';
import type {Query} from './postgres-adapter';
import {CsvError} from './csv-document';
import {importCsvInTransaction} from './csv-import-server';
import {importTimeCsvInTransaction} from './time-csv-server';
import {csvImportSignature} from './csv-import-plan';
type Job={id:string;author:string;kind:'tasks'|'time';account_version:number;signature:string;payload:{input:unknown;hash:string};lease:string;attempts:number;expired:boolean};
const query=(c:PoolClient):Query=>(sql,values)=>c.query(sql,values);
const code=(e:unknown)=>typeof (e as {code?:unknown})?.code==='string'&&/^[A-Z0-9_]{2,40}$/.test((e as {code:string}).code)?(e as {code:string}).code:'CSV_WORKER_ERROR';
export async function consumeCsvJob(client:PoolClient,control:Query,progress?:(id:string,processed:number,total:number)=>Promise<void>){
 const locked=(await client.query('SELECT pg_try_advisory_lock(73526532) ready')).rows[0].ready;if(!locked)return false;
 try{
  await client.query('BEGIN');
  const selected=(await client.query("SELECT *,created_at<clock_timestamp()-interval '24 hours' expired FROM work.csv_import_jobs WHERE state IN ('queued','running') AND available_at<=clock_timestamp() ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED")).rows[0];
  if(!selected){await client.query('COMMIT');return false;}
  const job=(await client.query("UPDATE work.csv_import_jobs SET state='running',lease=$2,attempts=attempts+1,processed=0,total=NULL,error_status=NULL,error_message=NULL,updated_at=clock_timestamp() WHERE id=$1 RETURNING *,created_at<clock_timestamp()-interval '24 hours' expired",[selected.id,randomUUID()])).rows[0] as Job;
  await client.query('COMMIT');
  try{
   await client.query('BEGIN');
   if(job.expired||job.attempts>5)throw new WorkError('Импорт не завершился вовремя. Проверьте файл и предпросмотр заново.',409);
   const {input,hash}=z.object({input:z.unknown(),hash:z.string().regex(/^[a-f0-9]{64}$/)}).strict().parse(job.payload);
   if(csvImportSignature({input,hash},job.author)!==job.signature)throw new WorkError('Параметры импорта повреждены. Проверьте файл заново.',409);
   // An account reset/deactivation is serialized with this authorized execution.
   const account=(await client.query('SELECT version,active,must_change,role FROM work.accounts WHERE id=$1 FOR SHARE',[job.author])).rows[0];
   if(!account||account.active!==1||account.must_change||account.version!==job.account_version)throw new WorkError('Учётная запись изменилась. Войдите и подтвердите импорт заново.',403);
   const report=async(processed:number,total:number)=>{
    const r=await control("UPDATE work.csv_import_jobs SET processed=$3,total=$4,updated_at=clock_timestamp() WHERE id=$1 AND lease=$2 AND state='running'",[job.id,job.lease,processed,total]);
    if(r.rowCount!==1)throw new WorkError('Исполнение импорта больше не принадлежит этому процессу.',409);
    await progress?.(job.id,processed,total);
   };
   const result=job.kind==='time'?await importTimeCsvInTransaction(query(client),input,hash,job.author,String(account.role),report,job.lease):await importCsvInTransaction(query(client),input,hash,job.author,report,job.lease);
   const total='skipped' in result?result.imported+result.existing+result.skipped:result.imported;
   const saved=await client.query("UPDATE work.csv_import_jobs SET state='completed',payload=NULL,lease=NULL,processed=$3,total=$3,updated_at=clock_timestamp() WHERE id=$1 AND lease=$2 AND state='running'",[job.id,job.lease,total]);
   if(saved.rowCount!==1)throw new WorkError('Исполнение импорта больше не принадлежит этому процессу.',409);
   // Receipt, task data and terminal job state have one commit boundary.
   await client.query('COMMIT');
  }catch(error){
   await client.query('ROLLBACK');
   const status=error instanceof WorkError?error.status:error instanceof z.ZodError||error instanceof CsvError?400:code(error)==='23505'?409:0;
   const terminal=!!status||job.attempts>=5;
   const message=error instanceof WorkError||error instanceof CsvError?error.message:terminal?'Не удалось завершить импорт. Данные этого запроса не сохранены. Проверьте файл заново.':'Попытка прервалась. Импорт будет повторён автоматически.';
   await control("UPDATE work.csv_import_jobs SET state=$3,payload=CASE WHEN $4 THEN NULL ELSE payload END,lease=NULL,processed=0,total=NULL,error_status=$5,error_message=$6,available_at=clock_timestamp()+$7*interval '1 second',updated_at=clock_timestamp() WHERE id=$1 AND lease=$2 AND state='running'",[job.id,job.lease,terminal?'failed':'queued',terminal,status||503,message,Math.min(30,2**job.attempts)]);
  }
  return true;
 }catch(error){try{await client.query('ROLLBACK');}catch{}throw error;}
 finally{await client.query('SELECT pg_advisory_unlock(73526532)');}
}
export type CsvRuntimeStatus={pid:number;state:'starting'|'running'|'retrying'|'stopped';updatedAt:string;processed:number;failures:number;lastErrorCode:string|null};
export async function runCsvRuntime(options:{connectionString:string;signal:AbortSignal;intervalMs?:number;ca?:string;onStatus?:(status:CsvRuntimeStatus)=>Promise<void>;onLog?:(message:string)=>void}){
 const interval=options.intervalMs??1000;if(!Number.isInteger(interval)||interval<100||interval>60000)throw Error('Invalid CSV interval');
 const local=['localhost','127.0.0.1','::1','[::1]'].includes(new URL(options.connectionString).hostname),settings={connectionString:options.connectionString,max:1,application_name:'work-csv',connectionTimeoutMillis:5000,idleTimeoutMillis:30000,statement_timeout:120000,lock_timeout:5000,idle_in_transaction_session_timeout:30000,ssl:local?false:{rejectUnauthorized:true,...(options.ca?{ca:options.ca}:{})}};
 const pool=new Pool(settings),control=new Pool({...settings,application_name:'work-csv-progress',statement_timeout:10000});
 const status:CsvRuntimeStatus={pid:process.pid,state:'starting',updatedAt:new Date().toISOString(),processed:0,failures:0,lastErrorCode:null};let lastBeat=0;
 const heartbeat=async(force=false)=>{if(!force&&Date.now()-lastBeat<5000)return;lastBeat=Date.now();status.updatedAt=new Date().toISOString();await options.onStatus?.({...status});};
 const heartbeatTimer=setInterval(()=>{void heartbeat().catch(()=>{status.lastErrorCode='CSV_STATUS_ERROR';});},5000);
 pool.on('error',e=>{status.lastErrorCode=code(e);});control.on('error',e=>{status.lastErrorCode=code(e);});
 const pause=()=>new Promise<void>(resolve=>{if(options.signal.aborted)return resolve();const end=()=>{clearTimeout(t);options.signal.removeEventListener('abort',end);resolve();},t=setTimeout(end,interval);options.signal.addEventListener('abort',end,{once:true});});
 try{
  options.onLog?.('CSV worker started');await heartbeat(true);
  while(!options.signal.aborted){let client:PoolClient|undefined,broken=false;
   try{client=await pool.connect();if(status.state!=='running'){status.state='running';await heartbeat(true);}const consumed=await consumeCsvJob(client,(s,v)=>control.query(s,v),async()=>heartbeat());status.state='running';status.lastErrorCode=null;if(consumed)status.processed++;
    await control.query("DELETE FROM work.csv_import_jobs WHERE state IN ('completed','failed','cancelled') AND updated_at<clock_timestamp()-interval '7 days'");await heartbeat();
   }catch(error){broken=true;status.state='retrying';status.failures++;status.lastErrorCode=code(error);options.onLog?.('CSV worker retry: '+status.lastErrorCode);await heartbeat(true);}
   finally{client?.release(broken);}
   await pause();
  }
 }finally{clearInterval(heartbeatTimer);await pool.end();await control.end();status.state='stopped';await heartbeat(true);options.onLog?.('CSV worker stopped');}
}
