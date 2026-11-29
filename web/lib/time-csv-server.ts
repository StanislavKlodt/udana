import {database,WorkError} from './database';
import type {Query} from './postgres-adapter';
import {csvImportContext} from './csv-import-server';
import {csvImportSignature,csvImportUuid} from './csv-import-plan';
import {buildTimeCsvPlan,normalizedTimeCsv,type TimeCsvContext,type JournalCsvEntry,type TimeCsvPlan} from './time-csv-plan';
import {parseTimeCsv,type TimeCsvInput} from './time-csv-schema';
import {lockTimeMutation} from './time-tracking-lock';
import {captureTimeCsv,finishTimeCsv} from './time-csv-batch';
import {standardTimeFields,validTimeField} from './time-fields';
import {fieldDefinitionSchema,nativeFieldsSchema} from './field-definition';
import {defaultViewSettings,viewSettingsSchema} from './view-settings';
import {patchTaskView} from './saved-task-views';
import type {CsvImportContext} from './csv-import-plan';
type Row=Record<string,unknown>;
function entry(r:Row):JournalCsvEntry{return {id:String(r.id),task:String(r.task_id),member:String(r.member_id),project:r.project_id===null?null:String(r.project_id),day:String(r.entry_day),milliseconds:Number(r.duration_ms),description:String(r.description),source:r.source as 'manual'|'stopwatch',deleted:!!r.deleted,version:Number(r.version),createdBy:String(r.created_by)};}
const save=(q:Query,key:string,value:unknown)=>q('INSERT INTO work.auth_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[key,JSON.stringify(value)]);
type ImportReceipt={author:string;result:{id:string;ids:string[];taskMap:Record<string,string>;importId:string;imported:number}};
export async function timeCsvContext(q:Query,input:TimeCsvInput,author:string,role:string,resolved?:TimeCsvPlan){
 const fields=await csvImportContext(q,input.project);if(!fields.timeAvailable)throw new WorkError('Учёт времени ещё не установлен.',503);
 const tasks=(await q(`WITH RECURSIVE scope(id) AS (SELECT task_id FROM work.task_projects WHERE project_id=$1 UNION SELECT t.id FROM work.tasks t JOIN scope s ON s.id=t.parent_id)
 SELECT id,title FROM work.tasks WHERE deleted=0 AND (id IN (SELECT id FROM scope) OR id IN (SELECT task_id FROM work.time_entries WHERE project_id=$1)) ORDER BY id LIMIT 20001`,[input.project])).rows as {id:string;title:string}[];
 if(tasks.length>20000)throw new WorkError('В проекте слишком много задач для этого импорта.',413);const scope=new Set(tasks.map(t=>t.id));
 const receipts=(await q("SELECT key,value FROM work.auth_settings WHERE key LIKE 'csv-import:%' AND (value::jsonb->'result'->>'id')=$1 ORDER BY key",[input.project])).rows.map(r=>({key:String(r.key),receipt:JSON.parse(String(r.value)) as ImportReceipt}));
 const selected=receipts.find(r=>r.key==='csv-import:'+input.taskImportId)?.receipt;if(input.taskImportId&&(!selected||selected.author!==author&&role!=='admin'))throw new WorkError('Исходный импорт задач не найден.',404);
 const aggregateInfo=new Map<string,{importId:string;originalAuthor:string}>();for(const {receipt} of receipts)for(const [i,task] of receipt.result.ids.entries())if(scope.has(task))aggregateInfo.set(csvImportUuid(receipt.result.importId+':time:'+i),{importId:receipt.result.importId,originalAuthor:receipt.author});
 const context:TimeCsvContext={members:fields.members,tasks,taskMap:selected?.result.taskMap||{},existing:[],markers:{},aggregates:[],fieldVersion:fields.fieldVersion,fieldSignature:csvImportSignature(fields,'time-import-fields')},provisional=resolved||buildTimeCsvPlan(input,context,author,role);
 const ids=[...new Set([...provisional.rows.flatMap(r=>[r.sourceId,r.id]),...aggregateInfo.keys()])],entries=(await q("SELECT *,entered_on::text entry_day FROM work.time_entries WHERE id=ANY($1::text[]) ORDER BY id",[ids])).rows.map(entry);
 context.existing=entries;context.aggregates=entries.filter(e=>aggregateInfo.has(e.id)).map(e=>({...e,...aggregateInfo.get(e.id)!}));
 context.reservedIds=(await q('SELECT id FROM work.time_sessions WHERE id=ANY($1::text[]) ORDER BY id',[ids])).rows.map(r=>String(r.id));
 const keys=[...new Set(provisional.rows.map(r=>r.key))];for(const r of (await q('SELECT key,value FROM work.auth_settings WHERE key=ANY($1::text[]) ORDER BY key',[keys])).rows)context.markers[String(r.key)]=JSON.parse(String(r.value));
 const imports=receipts.filter(r=>r.receipt.author===author||role==='admin').map(r=>({id:r.receipt.result.importId,count:r.receipt.result.imported,name:tasks.find(t=>t.id===r.receipt.result.ids[0])?.title||'Задачи проекта'}));return {context,fields,imports};
}
async function enableFields(q:Query,project:string,author:string,context:CsvImportContext){
 const all=new Map(context.fields.map(f=>[f.id,f])),next=[...context.projectFields];for(const standard of standardTimeFields(author)){const f=all.get(standard.id)||standard;if(!validTimeField(f)||f.timeKind!==standard.timeKind)throw new WorkError('Определения полей времени повреждены.',409);if(!all.has(f.id))await save(q,'field-definition:'+f.id,fieldDefinitionSchema.parse(f));if(!next.some(v=>v.id===f.id))next.push(f);}
 if(next.length>150)throw new WorkError('Нет места для двух полей времени.',409);if(next.length!==context.projectFields.length){await save(q,'project-fields:'+project,nativeFieldsSchema.parse(next));await save(q,'project-field-version:'+project,context.fieldVersion+1);}
 const key='view:'+author+':'+project,stored=(await q('SELECT value FROM work.auth_settings WHERE key=$1 FOR UPDATE',[key])).rows[0],parsed=stored?viewSettingsSchema.safeParse(JSON.parse(String(stored.value))):null,current=parsed?.success?parsed.data:defaultViewSettings(project),columns=standardTimeFields(author).map(f=>'custom:'+f.id),view=patchTaskView(current,{columns:[...current.columns,...columns.filter(c=>!current.columns.includes(c))]});await save(q,key,view);return view;
}
export async function previewTimeCsv(raw:unknown,author:string,role:string){const input=normalizedTimeCsv(raw);return database().transaction(async q=>{await q('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY',[]);const {context,imports}=await timeCsvContext(q,input,author,role),plan=buildTimeCsvPlan(input,context,author,role),doc=parseTimeCsv(input.csv,input.separator);return {accountId:author,hash:plan.hash,mapping:input.mapping,headers:doc.headers,rows:plan.rows.slice(0,100),total:plan.rows.length,add:plan.rows.filter(r=>r.status==='add').length,existing:plan.rows.filter(r=>r.status==='existing').length,skip:plan.rows.filter(r=>r.status==='skip').length,issues:plan.issues.slice(0,500),errors:plan.issues.filter(i=>i.level==='error').length,warnings:plan.issues.filter(i=>i.level==='warning').length,remove:plan.remove.length,imports,tasks:context.tasks};});}
export async function importTimeCsvInTransaction(q:Query,raw:unknown,hash:string,author:string,role:string,progress?:(processed:number,total:number)=>Promise<void>,jobLease?:string){
 const input=normalizedTimeCsv(raw),receiptKey='time-csv-import:'+input.importId,signature=csvImportSignature({input,hash},author);
 const readReceipt=async()=>{const row=(await q('SELECT value FROM work.auth_settings WHERE key=$1',[receiptKey])).rows[0];if(!row)return null;const saved=JSON.parse(String(row.value));if(saved.signature!==signature||saved.author!==author)throw new WorkError('Номер импорта уже использован с другими параметрами.',409);return saved.result;};
 const done=await readReceipt();if(done)return done;
 // Parse/resolve before the global mutation locks, then re-read and compare all
 // authorization, task, field, marker and journal context under those locks.
 const prepared=await timeCsvContext(q,input,author,role),plan=buildTimeCsvPlan(input,prepared.context,author,role);
 if(plan.hash!==hash||plan.issues.some(i=>i.level==='error')){const replay=await readReceipt();if(replay)return replay;if(plan.hash!==hash)throw new WorkError('Сопоставление или данные изменились. Обновите предпросмотр.',409);throw new WorkError('Исправьте ошибки подробного журнала перед импортом.');}
 const definitionsReady=standardTimeFields(author).every(standard=>{const field=prepared.fields.fields.find(f=>f.id===standard.id);return field&&validTimeField(field)&&field.timeKind===standard.timeKind&&prepared.fields.projectFields.some(f=>f.id===standard.id);});
 await q(definitionsReady?'SELECT pg_advisory_xact_lock_shared(73526505)':'SELECT pg_advisory_xact_lock(73526505)',[]);await lockTimeMutation(q);
 await q('SELECT pg_advisory_xact_lock(73526533,hashtext($1))',[input.importId]);const previous=await readReceipt();if(previous)return previous;
 if((await q("SELECT to_regclass('work.csv_import_jobs') ready",[])).rows[0].ready){const job=(await q('SELECT author,signature,state,lease,kind FROM work.csv_import_jobs WHERE id=$1',[input.importId])).rows[0];if(job&&(job.kind!=='time'||job.author!==author||job.signature!==signature||job.state!=='running'||!jobLease||job.lease!==jobLease))throw new WorkError('Этот импорт уже поставлен в очередь. Проверьте его состояние.',409);}
 const {context,fields}=await timeCsvContext(q,input,author,role,plan);if(csvImportSignature(context,'time-context')!==csvImportSignature(prepared.context,'time-context'))throw new WorkError('Сопоставление или данные изменились. Обновите предпросмотр.',409);
 const added=plan.rows.filter(r=>r.status==='add'),subjects=[...new Set([...added.map(r=>r.task),...plan.remove.map(e=>e.task)])].sort();
 const found=(await q('SELECT id FROM work.tasks WHERE id=ANY($1::text[]) AND deleted=0 ORDER BY id FOR UPDATE',[subjects])).rows;if(found.length!==subjects.length)throw new WorkError('Задача больше не доступна.',409);const before=await captureTimeCsv(q,subjects);
 const now=new Date().toISOString();if(plan.remove.length)await q('UPDATE work.time_entries SET deleted=true,version=version+1,updated_at=$2 WHERE id=ANY($1::text[])',[plan.remove.map(e=>e.id),now]);
 for(let offset=0;offset<added.length;offset+=500){const batch=added.slice(offset,offset+500);await q(`INSERT INTO work.time_entries(id,task_id,member_id,created_by,project_id,duration_ms,entered_on,description,source,deleted,version,created_at,updated_at)
 SELECT x.id,x.task,x.member,$2,x.project,x.milliseconds,x.day::date,x.description,x.source,false,1,$3::timestamptz,$3::timestamptz
 FROM jsonb_to_recordset($1::jsonb) AS x(id text,task text,member text,project text,milliseconds bigint,day text,description text,source text)`,[JSON.stringify(batch),author,now]);await q("INSERT INTO work.auth_settings(key,value) SELECT x.key,x.value FROM jsonb_to_recordset($1::jsonb) AS x(key text,value text)",[JSON.stringify(batch.map(r=>({key:r.key,value:JSON.stringify({fingerprint:r.fingerprint,id:r.id,importId:input.importId,author,sourceId:r.sourceId,namespace:input.namespace})})))]);await progress?.(Math.min(offset+500,added.length),plan.rows.length);}
 await finishTimeCsv(q,subjects,before,author,now);
 const viewSettings=subjects.length?await enableFields(q,input.project,author,fields):undefined,result={importId:input.importId,project:input.project,imported:added.length,existing:plan.rows.filter(r=>r.status==='existing').length,skipped:plan.rows.filter(r=>r.status==='skip').length,replaced:plan.remove.length,ids:added.map(r=>r.id),viewSettings};await q('INSERT INTO work.auth_settings(key,value) VALUES($1,$2)',[receiptKey,JSON.stringify({signature,author,result})]);return result;
}
export const importTimeCsv=(raw:unknown,hash:string,author:string,role:string)=>database().transaction(q=>importTimeCsvInTransaction(q,raw,hash,author,role));
export async function timeCsvStatus(id:string,author:string){const row=await database().prepare('SELECT value FROM auth_settings WHERE key=?').bind('time-csv-import:'+id).first<{value:string}>();if(!row)return {done:false,accountId:author};const saved=JSON.parse(row.value);if(saved.author!==author)throw new WorkError('Импорт не найден.',404);return {done:true,accountId:author,result:saved.result};}
