import {database,WorkError} from './database';
import type {Query} from './postgres-adapter';
import {lockTimeMutation} from './time-tracking-lock';
import {captureTimeBefore,enqueueTimeChange} from './time-tracking-events';
import {recordActivity} from './work-server';
import {elapsedWorkTime,enteredOnInZone,timeTrackingCommandSchema,trackedMinutes,trackingKey,type TimeEntryChange,type TimeEntry,type TimeEstimate,type WorkSession} from './time-tracking';
type Row=Record<string,unknown>;
const iso=(value:unknown)=>new Date(value as string).toISOString();
function entry(row:Row):TimeEntry{return {id:String(row.id),task:String(row.task_id),member:String(row.member_id),createdBy:String(row.created_by),project:row.project_id===null?null:String(row.project_id),durationMilliseconds:Number(row.duration_ms),durationMinutes:trackedMinutes(Number(row.duration_ms)),enteredOn:String(row.entered_on),description:String(row.description),version:Number(row.version),deleted:row.deleted===true,source:row.source as 'manual'|'stopwatch',createdAt:iso(row.created_at),updatedAt:iso(row.updated_at)};}
function session(row:Row):WorkSession{return {id:String(row.id),member:String(row.member_id),task:String(row.task_id),project:row.project_id===null?null:String(row.project_id),timeZone:String(row.time_zone),startedAt:iso(row.started_at),state:row.state as WorkSession['state'],version:Number(row.version)};}
const entrySelect="SELECT *,to_char(entered_on,'YYYY-MM-DD') entered_on FROM work.time_entries";
async function liveTask(q:Query,task:string,allowDeleted=false){const row=(await q('SELECT id,deleted FROM work.tasks WHERE id=$1 FOR UPDATE',[task])).rows[0];if(!row||!allowDeleted&&row.deleted)throw new WorkError('Задача не найдена.',404);}
async function validateMember(q:Query,id:string){if(!(await q('SELECT id FROM work.members WHERE id=$1',[id])).rows.length)throw new WorkError('Участник не найден.',404);}
async function validateProject(q:Query,task:string,id:string|null){if(id!==null&&!(await q('SELECT l.task_id FROM work.task_projects l JOIN work.projects p ON p.id=l.project_id WHERE l.task_id=$1 AND l.project_id=$2',[task,id])).rows.length)throw new WorkError('Задача не принадлежит выбранному проекту.',404);}
function checkVersion(actual:number,expected:number){if(actual!==expected)throw new WorkError('Учёт времени уже изменён. Обновите данные и повторите действие.',409);}
function checkEntryPermission(e:TimeEntry,author:string,role:string){if(role!=='admin'&&e.createdBy!==author&&e.member!==author)throw new WorkError('Изменять запись времени может её участник, автор или администратор.',403);}
async function writeEntry(q:Query,e:TimeEntry){await q('INSERT INTO work.time_entries(id,task_id,member_id,created_by,project_id,duration_ms,entered_on,description,source,deleted,version,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT(id) DO UPDATE SET member_id=excluded.member_id,project_id=excluded.project_id,duration_ms=excluded.duration_ms,entered_on=excluded.entered_on,description=excluded.description,deleted=excluded.deleted,version=excluded.version,updated_at=excluded.updated_at',[e.id,e.task,e.member,e.createdBy,e.project,e.durationMilliseconds,e.enteredOn,e.description,e.source,e.deleted,e.version,e.createdAt,e.updatedAt]);}
async function writeSession(q:Query,s:WorkSession){await q('INSERT INTO work.time_sessions(member_id,id,task_id,project_id,time_zone,started_at,state,version) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(member_id) DO UPDATE SET id=excluded.id,task_id=excluded.task_id,project_id=excluded.project_id,time_zone=excluded.time_zone,started_at=excluded.started_at,state=excluded.state,version=excluded.version',[s.member,s.id,s.task,s.project,s.timeZone,s.startedAt,s.state,s.version]);}
async function mutateEntry(q:Query,v:TimeEntryChange,author:string,role:string,now:string,task?:string):Promise<TimeEntry>{
 if(v.operation==='entry.create'){
   if(task!==undefined&&v.task!==task)throw new WorkError('Запись принадлежит другой задаче.',409);await liveTask(q,v.task);await validateMember(q,v.member);await validateProject(q,v.task,v.project);
   if((await q('SELECT id FROM work.time_entries WHERE id=$1',[v.id])).rows.length||(await q('SELECT id FROM work.time_sessions WHERE id=$1',[v.id])).rows.length)throw new WorkError('Идентификатор записи уже занят.',409);
   const e:TimeEntry={id:v.id,task:v.task,member:v.member,createdBy:author,project:v.project,durationMilliseconds:v.durationMinutes*60000,durationMinutes:v.durationMinutes,enteredOn:v.enteredOn,description:v.description,version:1,deleted:false,source:'manual',createdAt:now,updatedAt:now};await writeEntry(q,e);await recordActivity(q,e.task,author,'Добавлена запись рабочего времени',[]);return e;
  }else if(v.operation==='entry.update'||v.operation==='entry.delete'||v.operation==='entry.restore'){
   const row=(await q(entrySelect+' WHERE id=$1',[v.id])).rows[0];if(!row)throw new WorkError('Запись времени не найдена.',404);const e=entry(row);if(task!==undefined&&e.task!==task)throw new WorkError('Запись принадлежит другой задаче.',409);await liveTask(q,e.task);checkEntryPermission(e,author,role);checkVersion(e.version,v.version);
   if(v.operation==='entry.update'){if(e.deleted)throw new WorkError('Запись времени удалена.',409);await validateMember(q,v.member);if(v.project!==e.project)await validateProject(q,e.task,v.project);Object.assign(e,{member:v.member,project:v.project,...(v.durationMinutes===undefined?{}:{durationMilliseconds:v.durationMinutes*60000,durationMinutes:v.durationMinutes}),enteredOn:v.enteredOn,description:v.description});}
   else {const deleted=v.operation==='entry.delete';if(e.deleted===deleted)throw new WorkError(deleted?'Запись уже удалена.':'Запись уже восстановлена.',409);e.deleted=deleted;}
   e.version++;e.updatedAt=now;await writeEntry(q,e);await recordActivity(q,e.task,author,v.operation==='entry.delete'?'Удалена запись рабочего времени':v.operation==='entry.restore'?'Восстановлена запись рабочего времени':'Изменена запись рабочего времени',[]);return e;
  }else throw new WorkError('Действие не найдено.');
}
export async function timeTrackingInTransaction(q:Query,input:unknown,author:string,role:string,now=new Date().toISOString()){
 const v=timeTrackingCommandSchema.parse(input);iso(now);
 await lockTimeMutation(q);
 const receiptKey='time-request:'+author+':'+v.requestId,signature=JSON.stringify(v),oldReceipt=(await q('SELECT value FROM work.auth_settings WHERE key=$1',[receiptKey])).rows[0];
 if(oldReceipt){const saved=JSON.parse(String(oldReceipt.value));if(saved.signature!==signature)throw new WorkError('Запрос учёта времени уже использован с другими параметрами.',409);return saved.result;}
 const subject='task' in v?v.task:String((await q(v.operation.startsWith('session.')?'SELECT task_id FROM work.time_sessions WHERE member_id=$1':'SELECT task_id FROM work.time_entries WHERE id=$1',[v.operation.startsWith('session.')?author:v.id])).rows[0]?.task_id||'');
 const before=subject?await captureTimeBefore(q,subject):null;
 let result:Record<string,unknown>;
 if(v.operation==='journal.save'){
  await liveTask(q,v.task);const entries:TimeEntry[]=[];for(const change of v.changes)entries.push(await mutateEntry(q,change,author,role,now,v.task));result={entries};
 }else if(v.operation==='estimate.set'){
  await liveTask(q,v.task);const row=(await q('SELECT * FROM work.time_estimates WHERE task_id=$1',[v.task])).rows[0];checkVersion(Number(row?.version||0),v.version);
  await q('INSERT INTO work.time_estimates(task_id,minutes,version) VALUES($1,$2,$3) ON CONFLICT(task_id) DO UPDATE SET minutes=excluded.minutes,version=excluded.version',[v.task,v.minutes,v.version+1]);
  if((row?.minutes===null?null:row?.minutes===undefined?null:Number(row.minutes))!==v.minutes)await recordActivity(q,v.task,author,'Изменена оценка времени',[]);
  result={estimate:{task:v.task,minutes:v.minutes,version:v.version+1} satisfies TimeEstimate};
 }else if(v.operation==='entry.create'||v.operation==='entry.update'||v.operation==='entry.delete'||v.operation==='entry.restore'){
  result={entry:await mutateEntry(q,v,author,role,now)};
 }else{
  const row=(await q('SELECT * FROM work.time_sessions WHERE member_id=$1',[author])).rows[0],old=row?session(row):null;checkVersion(old?.version||0,v.version);
  if(v.operation==='session.start'){
   if(old?.state==='running')throw new WorkError('Сначала остановите текущий секундомер.',409);await liveTask(q,v.task);await validateProject(q,v.task,v.project);
   if((await q('SELECT member_id FROM work.time_sessions WHERE id=$1',[v.id])).rows.length||(await q('SELECT id FROM work.time_entries WHERE id=$1',[v.id])).rows.length)throw new WorkError('Идентификатор секундомера уже занят.',409);
   const next:WorkSession={id:v.id,task:v.task,member:author,project:v.project,timeZone:v.timeZone,startedAt:now,state:'running',version:v.version+1};await writeSession(q,next);result={session:next};
  }else if(v.operation==='session.stop'||v.operation==='session.cancel'){
   if(!old||old.state!=='running'||old.id!==v.id)throw new WorkError('Этот секундомер уже остановлен или заменён.',409);await liveTask(q,old.task,true);
   const elapsed=elapsedWorkTime(old,now),next:WorkSession={...old,state:v.operation==='session.stop'?'stopped':'cancelled',version:v.version+1};await writeSession(q,next);result={session:next};
   if(v.operation==='session.stop'){
    if((await q('SELECT id FROM work.time_entries WHERE id=$1',[old.id])).rows.length)throw new WorkError('Идентификатор записи секундомера уже занят.',409);
    const e:TimeEntry={id:old.id,task:old.task,member:author,createdBy:author,project:old.project,durationMilliseconds:elapsed,durationMinutes:trackedMinutes(elapsed),enteredOn:enteredOnInZone(old.startedAt,old.timeZone),description:'',source:'stopwatch',deleted:false,version:1,createdAt:now,updatedAt:now};await writeEntry(q,e);await recordActivity(q,e.task,author,'Секундомер остановлен; рабочее время записано',[]);result.entry=e;
   }
  }else throw new WorkError('Действие не найдено.');
 }
 if(subject)await enqueueTimeChange(q,subject,before,author);
 await q('INSERT INTO work.auth_settings(key,value) VALUES($1,$2)',[receiptKey,JSON.stringify({signature,result})]);return result;
}
export function timeTrackingCommand(input:unknown,author:string,role:string){return database().transaction(q=>timeTrackingInTransaction(q,input,author,role));}
export async function timeTrackingRead(task:string|null,author:string,after:string|null=null,limit=50){
 if(task!==null)trackingKey.parse(task);if(after!==null)trackingKey.parse(after);
 if(!Number.isInteger(limit)||limit<1||limit>100)throw new WorkError('Неверный размер страницы.');
 return database().transaction(async q=>{
  await q('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY',[]);
  const now=new Date().toISOString(),own=(await q('SELECT s.*,t.deleted task_deleted FROM work.time_sessions s JOIN work.tasks t ON t.id=s.task_id WHERE s.member_id=$1',[author])).rows[0];
  const current=own?{...session(own),taskDeleted:!!own.task_deleted,elapsedMilliseconds:elapsedWorkTime(session(own),now)}:null;
  if(!task)return {now,session:current};
  if(!(await q('SELECT id FROM work.tasks WHERE id=$1 AND deleted=0',[task])).rows.length)throw new WorkError('Задача не найдена.',404);
  const estimateRow=(await q('SELECT * FROM work.time_estimates WHERE task_id=$1',[task])).rows[0],estimate:TimeEstimate={task,minutes:estimateRow?.minutes===null||!estimateRow?null:Number(estimateRow.minutes),version:Number(estimateRow?.version||0)};
  let cursor:Row|undefined;if(after!==null){cursor=(await q('SELECT created_at,id FROM work.time_entries WHERE id=$1 AND task_id=$2',[after,task])).rows[0];if(!cursor)throw new WorkError('Страница журнала не найдена.',400);}
  const rows=(await q(entrySelect+" WHERE task_id=$1 AND NOT deleted"+(cursor?' AND (created_at,id)<($3::timestamptz,$4::text)':'')+' ORDER BY created_at DESC,id DESC LIMIT $2',[task,limit+1,...(cursor?[cursor.created_at,cursor.id]:[])])).rows;
  const entries=rows.slice(0,limit).map(entry),total=(await q('SELECT coalesce(sum(duration_ms),0) actual FROM work.time_entries WHERE task_id=$1 AND NOT deleted',[task])).rows[0];
  const rollup=(await q('WITH RECURSIVE tree(id) AS (SELECT id FROM work.tasks WHERE id=$1 AND deleted=0 UNION SELECT t.id FROM work.tasks t JOIN tree ON tree.id=t.parent_id WHERE t.deleted=0) SELECT (SELECT coalesce(sum(e.minutes),0) FROM work.time_estimates e JOIN tree ON tree.id=e.task_id) estimated,(SELECT coalesce(sum(e.duration_ms),0) FROM work.time_entries e JOIN tree ON tree.id=e.task_id WHERE NOT e.deleted) actual',[task])).rows[0];
  return {now,session:current,estimate,entries,next:rows.length>limit?entries[entries.length-1].id:null,own:{actualMilliseconds:Number(total.actual),estimatedMinutes:estimate.minutes||0},rollup:{actualMilliseconds:Number(rollup.actual),estimatedMinutes:Number(rollup.estimated)}};
 });
}
