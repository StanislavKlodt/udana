import {database,WorkError} from './database';
import type {Query} from './postgres-adapter';
import {csvImportInputSchema} from './csv-import-schema';
import {timeCsvInputSchema} from './time-csv-schema';
import {csvImportSignature} from './csv-import-plan';
import {csvImportStatus} from './csv-import-server';
import {timeCsvStatus} from './time-csv-server';
import type {CsvJob,CsvJobStatus,CsvJobKind} from './csv-jobs';
type Row=Record<string,unknown>;
export function publicCsvJob(row:Row):CsvJob{return {id:String(row.id),state:row.state as CsvJob['state'],processed:Number(row.processed),total:row.total===null?null:Number(row.total),attempts:Number(row.attempts),...(row.error_message?{error:String(row.error_message),errorStatus:Number(row.error_status)||500}:{})};}
const columns='id,author,kind,state,processed,total,attempts,error_status,error_message';
const receiptPrefix=(kind:CsvJobKind)=>kind==='time'?'time-csv-import:':'csv-import:';
export async function enqueueCsvInTransaction(q:Query,raw:unknown,hash:string,author:string,kind:CsvJobKind='tasks'){
 const input=kind==='time'?timeCsvInputSchema.parse(raw):csvImportInputSchema.parse(raw),signature=csvImportSignature({input,hash},author);
 await q('SELECT pg_advisory_xact_lock(73526531)',[]);
 await q('SELECT pg_advisory_xact_lock(73526533,hashtext($1))',[input.importId]);
 const receipt=(await q('SELECT value FROM work.auth_settings WHERE key=$1',[receiptPrefix(kind)+input.importId])).rows[0];
 if(receipt){const r=JSON.parse(String(receipt.value));if(r.author!==author||r.signature!==signature)throw new WorkError('Этот номер импорта уже использован.',409);return {accountId:author,done:true,result:r.result};}
 const previous=(await q('SELECT '+columns+',signature FROM work.csv_import_jobs WHERE id=$1',[input.importId])).rows[0];
 if(previous){if(previous.author!==author||previous.signature!==signature||previous.kind!==kind)throw new WorkError('Этот номер импорта уже использован.',409);if(['failed','cancelled'].includes(String(previous.state)))throw new WorkError(String(previous.error_message||'Импорт отменён. Проверьте файл заново.'),Number(previous.error_status)||409);return {accountId:author,done:false,job:publicCsvJob(previous)};}
 const account=(await q('SELECT version,active,must_change FROM work.accounts WHERE id=$1',[author])).rows[0];
 if(!account||account.active!==1||account.must_change)throw new WorkError('Для импорта нужен действующий вход без временного пароля.',403);
 const usage=(await q("SELECT count(*) n,COALESCE(sum(octet_length(payload::text)),0) bytes,count(*) FILTER(WHERE author=$1) own FROM work.csv_import_jobs WHERE state IN ('queued','running')",[author])).rows[0];
 if(Number(usage.n)>=20||Number(usage.own)>=3||Number(usage.bytes)+Buffer.byteLength(JSON.stringify({input,hash}))>128_000_000)throw new WorkError('В очереди уже есть большие импорты. Дождитесь их завершения.',429);
 const row=(await q("INSERT INTO work.csv_import_jobs(id,author,account_version,project_id,signature,state,payload,kind) VALUES($1,$2,$3,$4,$5,'queued',$6::jsonb,$7) RETURNING "+columns,[input.importId,author,account.version,input.project,signature,JSON.stringify({input,hash}),kind])).rows[0];
 return {accountId:author,done:false,job:publicCsvJob(row)};
}
export const enqueueCsv=(raw:unknown,hash:string,author:string,kind:CsvJobKind='tasks')=>database().transaction(q=>enqueueCsvInTransaction(q,raw,hash,author,kind));
export async function queuedCsvStatus(id:string,author:string,kind:CsvJobKind='tasks'):Promise<CsvJobStatus|null>{
 const row=(await database().transaction(q=>q('SELECT '+columns+' FROM work.csv_import_jobs WHERE id=$1',[id]))).rows[0];
 if(!row)return null;if(row.author!==author||row.kind!==kind)throw new WorkError('Импорт не найден.',404);
 if(row.state==='completed')return {...await (kind==='time'?timeCsvStatus(id,author):csvImportStatus(id,author)),job:publicCsvJob(row)};
 return {accountId:author,done:false,job:publicCsvJob(row)};
}
export async function cancelQueuedCsv(id:string,author:string,kind:CsvJobKind='tasks'){return database().transaction(async q=>{
 const row=(await q('SELECT '+columns+' FROM work.csv_import_jobs WHERE id=$1 FOR UPDATE',[id])).rows[0];
 if(!row||row.author!==author||row.kind!==kind)throw new WorkError('Импорт не найден.',404);
 if(row.state==='running')throw new WorkError('Импорт уже выполняется. Его можно оставить работать и закрыть окно.',409);
 if(row.state==='completed'){const saved=(await q('SELECT value FROM work.auth_settings WHERE key=$1',[receiptPrefix(kind)+id])).rows[0];if(!saved)throw new WorkError('Подтверждение импорта временно недоступно.',503);return {accountId:author,done:true,result:JSON.parse(String(saved.value)).result,job:publicCsvJob(row)};}
 if(row.state!=='queued')return {accountId:author,done:false,job:publicCsvJob(row)};
 const updated=(await q("UPDATE work.csv_import_jobs SET state='cancelled',payload=NULL,lease=NULL,error_status=409,error_message='Импорт отменён до начала загрузки.',updated_at=clock_timestamp() WHERE id=$1 RETURNING "+columns,[id])).rows[0];
 return {accountId:author,done:false,job:publicCsvJob(updated)};
 });}
