import {z} from 'zod';
import {database,WorkError} from './database';
import type {Query} from './postgres-adapter';
import {readFieldState} from './custom-fields';
import {recordActivity} from './work-server';
import {startTaskTimer,pauseTaskTimer,resumeTaskTimer,rebaseTaskTimer,timerView,taskTimerSchema,type TaskTimer} from './task-timer';
import {timerCommandSchema} from './task-timer-command';
import type {TimerCommand} from './task-timer-command';
export {timerCommandSchema} from './task-timer-command';
export type {TimerCommand} from './task-timer-command';
import {projectWorkHours,type ProjectScheduleSettings} from './project-work-hours';

const key=z.string().regex(/^[A-Za-z0-9._-]{1,200}$/);
export type TimerRecord={task:string;field:string;project:string;timer:TaskTimer};
const recordSchema=z.object({task:key,field:key,project:key,timer:taskTimerSchema}).strict();
const timerKey=(task:string,field:string)=>'task-timer:'+task+':'+field;
export const lockTaskTimers=(q:Query)=>q('SELECT pg_advisory_xact_lock(73526506)',[]);
async function setting(q:Query,key:string){const row=(await q('SELECT value FROM work.auth_settings WHERE key=$1',[key])).rows[0];return row?JSON.parse(String(row.value)):null;}
const write=(q:Query,key:string,value:unknown)=>q('INSERT INTO work.auth_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[key,JSON.stringify(value)]);
export function readTimerRecords(rows:{key:string;value:string}[]):TimerRecord[]{
 return rows.filter(r=>r.key.startsWith('task-timer:')).map(r=>{const parsed=recordSchema.parse(JSON.parse(r.value));if(r.key!==timerKey(parsed.task,parsed.field))throw Error('Ключ таймера не совпадает с записью.');return parsed;});
}
export async function timerCommandInTransaction(q:Query,input:unknown,author:string,now=new Date().toISOString()){
 const v=timerCommandSchema.parse(input);
 // Field edits never lock timers or task rows. This shared lock always precedes
 // the timer mutex; project schedule writes take the timer mutex before their row.
 await q('SELECT pg_advisory_xact_lock_shared(73526505)',[]);await lockTaskTimers(q);
 const receiptKey='timer-request:'+author+':'+v.requestId,signature=JSON.stringify({author,...v});
 const receipt=await setting(q,receiptKey);
 if(receipt){if(receipt.signature!==signature)throw new WorkError('Запрос таймера уже использован с другими параметрами.',409);return receipt.result as {record:TimerRecord};}
 const task=(await q('SELECT id,deleted FROM work.tasks WHERE id=$1 FOR UPDATE',[v.task])).rows[0];
 if(!task||task.deleted)throw new WorkError('Задача не найдена.',404);
 const oldRaw=await setting(q,timerKey(v.task,v.field)),old=oldRaw?recordSchema.parse(oldRaw):null;
 const linked=(await q('SELECT task_id FROM work.task_projects WHERE task_id=$1 AND project_id=$2',[v.task,v.project])).rows.length>0;
 if(!linked&&(!old||old.project!==v.project))throw new WorkError('Задача не принадлежит проекту таймера.',404);
 if(old&&old.project!==v.project)throw new WorkError('Для общего поля используйте проект, в котором запущен таймер.',409);
 const sources=(await q("SELECT object_id,payload FROM work.asana_sources WHERE kind='project'",[])).rows as {object_id:string;payload:string}[];
 const definitions=(await q("SELECT key,value FROM work.auth_settings WHERE key LIKE 'project-fields:%' OR key LIKE 'field-definition:%'",[])).rows as {key:string;value:string}[];
 const fields=readFieldState(sources,definitions),attached=fields.projectFields[v.project]?.find(f=>f.id===v.field);
 const field=attached||(old?fields.fieldDefinitions.find(f=>f.id===v.field):undefined);
 if(!field||field.type!=='timer'||field.readOnly)throw new WorkError('Поле таймера недоступно в проекте.',404);
 if((old?.timer.version||0)!==v.version)throw new WorkError('Таймер уже изменён коллегой. Обновите его состояние перед сохранением.',409);
 let schedule=(await setting(q,'project:'+v.project)||{}) as ProjectScheduleSettings;
 if(!schedule.workHours){
  const defaultKey='project-timer-clock:'+v.project;
  const savedZone=await setting(q,defaultKey),zone=savedZone||old?.timer.clock.timeZone||v.timeZone||'UTC';
  if(!savedZone)await write(q,defaultKey,zone);schedule={...schedule,workHours:projectWorkHours(schedule,zone)};
 }
 let timer:TaskTimer;
 try{
  if(v.operation==='start'){timer=startTaskTimer(v.duration!,schedule,author,now);timer.version=(old?.timer.version||0)+1;}
  else{if(!old)throw new WorkError('Сначала запустите таймер.');timer=v.operation==='pause'?pauseTaskTimer(old.timer,author,now):resumeTaskTimer(old.timer,schedule,author,now);}
 }catch(e){if(e instanceof WorkError)throw e;throw new WorkError(e instanceof Error?e.message:'Проверьте настройки таймера.');}
 const record={task:v.task,field:v.field,project:v.project,timer:taskTimerSchema.parse(timer)},result={record};
 if(JSON.stringify(old?.timer)!==JSON.stringify(timer)){
  await write(q,timerKey(v.task,v.field),record);
  await recordActivity(q,v.task,author,field.name+': '+(v.operation==='start'?'таймер запущен':timer.state==='expired'?'таймер истёк':v.operation==='pause'?'таймер приостановлен':'таймер продолжен'),[]);
 }
 await write(q,receiptKey,{signature,result});return result;
}
export function taskTimerCommand(input:unknown,author:string){return database().transaction(q=>timerCommandInTransaction(q,input,author));}
export async function timerAutomationCommandInTransaction(q:Query,input:Omit<TimerCommand,'version'>,author:string){
 await q('SELECT pg_advisory_xact_lock_shared(73526505)',[]);await lockTaskTimers(q);
 const receipt=await setting(q,'timer-request:'+author+':'+input.requestId);
 const current=await setting(q,timerKey(input.task,input.field));
 const version=receipt?Number(JSON.parse(receipt.signature).version):Number(current?.timer.version||0);
 return timerCommandInTransaction(q,{...input,version},author);
}
export async function projectTimerScheduleChanged(q:Query,project:string,schedule:ProjectScheduleSettings,now:string){
 // Caller owns the timer mutex and project row. No task row lock is taken here:
 // ordinary task/date edits may already own task rows when reading a project.
 const rows=(await q("SELECT key,value FROM work.auth_settings WHERE key LIKE 'task-timer:%'",[])).rows as {key:string;value:string}[];
 const records=readTimerRecords(rows).filter(r=>r.project===project&&r.timer.state==='running');
 const zone=await setting(q,'project-timer-clock:'+project);
 for(const record of records){const clock=schedule.workHours?schedule:{...schedule,workHours:projectWorkHours(schedule,zone||record.timer.clock.timeZone)};const timer=rebaseTaskTimer(record.timer,clock,now);await write(q,timerKey(record.task,record.field),{...record,timer});}
 return records.length;
}
export async function taskTimersRead(now=new Date().toISOString()){
 return database().transaction(async q=>{
  const rows=(await q("SELECT s.key,s.value FROM work.auth_settings s JOIN work.tasks t ON t.id=split_part(s.key,':',2) WHERE s.key LIKE 'task-timer:%' AND t.deleted=0 ORDER BY s.key",[])).rows as {key:string;value:string}[];
  return {records:readTimerRecords(rows).map(r=>({...r,view:timerView(r.timer,now)})),now};
 });
}
