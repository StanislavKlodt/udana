import {Temporal} from '@js-temporal/polyfill';
import type {Task,TaskDetails,WorkData} from './work-types';

export type Schedule=Pick<TaskDetails,'start'|'dueTime'|'startTime'|'dueAt'|'startAt'|'timeZone'>;
export class ScheduleError extends Error {}
export function deviceTimeZone(){return Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';}
export function validTimeZone(zone:string){try{new Intl.DateTimeFormat('en',{timeZone:zone});return true;}catch{return false;}}
export function instantParts(instant:string,zone:string){
 const z=Temporal.Instant.from(instant).toZonedDateTimeISO(zone);
 return {date:z.toPlainDate().toString(),time:z.toPlainTime().toString({smallestUnit:'minute'})};
}
export function instantDay(instant:string|null|undefined,zone=deviceTimeZone()){
 if(!instant)return '';try{return /^\d{4}-\d{2}-\d{2}$/.test(instant)?Temporal.PlainDate.from(instant).toString():instantParts(instant,zone).date;}catch{return '';}
}
export function wallInstant(date:string,time:string,zone:string,recurring=false){
 try{
  const wall=Temporal.PlainDateTime.from(date+'T'+time),z=wall.toZonedDateTime(zone,{disambiguation:'compatible'});
  // A repeated hour uses its first occurrence. A skipped hour is rejected for explicit input;
  // recurrence keeps the clock intention and advances across the DST gap.
  if(!recurring&&!z.toPlainDateTime().equals(wall))throw new ScheduleError('Это время отсутствует из-за перевода часов. Выберите другое время.');
  return z.toInstant().toString();
 }catch(e){if(e instanceof ScheduleError)throw e;throw new ScheduleError('Проверьте дату, время и часовой пояс.');}
}
export const emptySchedule={start:null,startTime:null,dueTime:null,startAt:null,dueAt:null,timeZone:null} as const;
export function configureSchedule(meta:Partial<Schedule>,due:string|null,patch:Record<string,unknown>,recurring=false){
 const touched=['due','start','dueTime','startTime','timeZone'].some(k=>Object.hasOwn(patch,k));
 // An unrelated edit must not reinterpret an imported timestamp or old wall time.
 if(!touched)return;
 if(!due&&(meta.start||meta.dueTime||meta.startTime))throw new ScheduleError('Сначала укажите срок выполнения.');
 if(meta.startTime&&!meta.start)throw new ScheduleError('Для времени начала укажите дату начала.');
 if(meta.start&&due&&meta.start>due)throw new ScheduleError('Начало не может быть позже срока выполнения.');
 const zone=meta.timeZone||'UTC';
 if(!validTimeZone(zone))throw new ScheduleError('Часовой пояс не найден.');
 const convert=(date:string|null,time:string|null|undefined,old:string|null|undefined)=>{
  if(!date||!time)return null;
  // Preserve the precise imported instant (seconds and second occurrence of a repeated hour).
  if(old){const parts=instantParts(old,zone);if(parts.date===date&&parts.time===time)return old;}
  return wallInstant(date,time,zone,recurring);
 };
 meta.dueAt=convert(due,meta.dueTime,meta.dueAt);
 meta.startAt=convert(meta.start||null,meta.startTime,meta.startAt);
 meta.timeZone=meta.dueAt||meta.startAt?zone:null;
 if(meta.startAt&&meta.dueAt&&Temporal.Instant.compare(meta.startAt,meta.dueAt)>0)throw new ScheduleError('Время начала не может быть позже срока выполнения.');
}
export function importedSchedule(source:{start_on?:string|null;due_at?:unknown;start_at?:unknown},due:string|null):Partial<Schedule>{
 const result:Partial<Schedule>={start:source.start_on||null};
 for(const [field,dateField,timeField] of [['due_at','dueAt','dueTime'],['start_at','startAt','startTime']] as const){
  const instant=source[field];if(typeof instant!=='string')continue;
  try{const parts=instantParts(instant,'UTC');if(field==='due_at'&&due!==parts.date)continue;result[dateField]=Temporal.Instant.from(instant).toString();result[timeField]=parts.time;result.timeZone='UTC';if(field==='start_at')result.start=parts.date;}catch{}
 }
 return result;
}
export function mergeScheduleMetadata<T extends Partial<Schedule>>(imported:T,native:T):T{
 const result={...imported,...native};
 // Older Udana edits had wall clocks but no UTC fields. An explicit removal/change
 // must not revive the old imported time just because its source remains available.
 if(!Object.hasOwn(native,'dueAt')&&Object.hasOwn(native,'dueTime')&&native.dueTime!==imported.dueTime)result.dueAt=null;
 if(!Object.hasOwn(native,'startAt')&&(Object.hasOwn(native,'start')&&native.start!==imported.start||Object.hasOwn(native,'startTime')&&native.startTime!==imported.startTime))result.startAt=null;
 if(!result.dueAt&&!result.startAt&&!Object.hasOwn(native,'timeZone'))result.timeZone=null;
 return result;
}
export function projectSchedule(data:WorkData,zone:string,now=Date.now()):WorkData{
 const details={...data.taskDetails};
 const tasks=data.tasks.map(task=>{
  const d=details[task.id];if(!d?.dueAt&&!d?.startAt)return task;
  const next={...d};let due=task.due;
  if(d.dueAt){const parts=instantParts(d.dueAt,zone);due=parts.date;next.dueTime=parts.time;}
  if(d.startAt){const parts=instantParts(d.startAt,zone);next.start=parts.date;next.startTime=parts.time;}
  next.timeZone=zone;details[task.id]=next;
  return due===task.due?task:{...task,due};
 });
 return {...data,tasks,taskDetails:details,scheduleContext:{timeZone:zone,now}};
}
export function isTaskOverdue(task:Task,data:Pick<WorkData,'taskDetails'|'scheduleContext'>|undefined,today:string,includeCompleted=false){
 if(!task.due||!includeCompleted&&task.completed)return false;
 const detail=data?.taskDetails?.[task.id],now=data?.scheduleContext?.now??Date.now();
 if(detail?.dueAt)return Date.parse(detail.dueAt)<now;
 if(detail?.dueTime){try{return Date.parse(wallInstant(task.due,detail.dueTime,detail.timeZone||data?.scheduleContext?.timeZone||deviceTimeZone()))<now;}catch{}}
 return task.due<today;
}
// UI date moves are expressed in the viewer's wall clock, not the storage/server zone.
export function scheduleMove(task:Task,data:WorkData,patch:{due:string|null;start?:string|null}){
 const d=data.taskDetails?.[task.id];
 return {...patch,dueTime:patch.due?d?.dueTime||null:null,startTime:patch.start?d?.startTime||null:null,timeZone:data.scheduleContext?.timeZone||deviceTimeZone()};
}
