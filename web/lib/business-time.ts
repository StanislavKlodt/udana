import {Temporal} from '@js-temporal/polyfill';
import {workDays} from './work-schedule';
import {projectWorkHours,type ProjectScheduleSettings} from './project-work-hours';

// SLA time is measured in actual milliseconds inside each local working window.
// Dates move in the project's zone, never by adding 24 hours across a DST change.
export type BusinessClock=ReturnType<typeof businessClock>;
const dayLimit=36600;
export function businessClock(settings:ProjectScheduleSettings,zone='UTC'){
 const days=[...workDays(settings.workingDays)],hours=projectWorkHours(settings,zone);
 const timeZone=hours.timeZone;
 Temporal.Now.zonedDateTimeISO(timeZone);
 return {days,timeZone,intervals:Object.fromEntries(days.map(day=>[day,hours.enabled?hours.intervals[day]:{start:'00:00',end:'24:00'}]))};
}
function instant(value:string){return Temporal.Instant.from(value).epochMilliseconds;}
function window(date:Temporal.PlainDate,clock:BusinessClock):[number,number]|null{
 const weekday=date.dayOfWeek%7,interval=clock.intervals[weekday];
 if(!clock.days.includes(weekday)||!interval)return null;
 const start=date.toPlainDateTime(interval.start).toZonedDateTime(clock.timeZone,{disambiguation:'compatible'}).epochMilliseconds;
 const end=interval.end==='24:00'?date.add({days:1}).toZonedDateTime(clock.timeZone).epochMilliseconds:date.toPlainDateTime(interval.end).toZonedDateTime(clock.timeZone,{disambiguation:'compatible'}).epochMilliseconds;
 return end>start?[start,end]:null;
}
function localDate(value:string,clock:BusinessClock){return Temporal.Instant.from(value).toZonedDateTimeISO(clock.timeZone).toPlainDate();}
function usable(clock:BusinessClock){return clock.days.some(day=>clock.intervals[day]!==null&&clock.intervals[day]!==undefined);}
function checkRange(first:Temporal.PlainDate,last:Temporal.PlainDate){if(first.until(last,{largestUnit:'day'}).days>dayLimit)throw Error('Слишком большой период расчёта таймера.');}
export function businessElapsed(from:string,to:string,clock:BusinessClock):number{
 const start=instant(from),end=instant(to);
 if(end<start)throw Error('Окончание таймера не может быть раньше начала.');
 if(end===start||!usable(clock))return 0;
 let date=localDate(from,clock);const last=localDate(to,clock);checkRange(date,last);let elapsed=0;
 while(Temporal.PlainDate.compare(date,last)<=0){const span=window(date,clock);if(span)elapsed+=Math.max(0,Math.min(end,span[1])-Math.max(start,span[0]));date=date.add({days:1});}
 return elapsed;
}
export function businessDeadline(from:string,milliseconds:number,clock:BusinessClock):string{
 if(!Number.isSafeInteger(milliseconds)||milliseconds<0)throw Error('Укажите неотрицательную длительность таймера.');
 const start=instant(from);if(milliseconds===0)return Temporal.Instant.from(from).toString();
 if(!usable(clock))throw Error('В рабочем графике нет интервалов для запуска таймера.');
 let date=localDate(from,clock),remaining=milliseconds;
 for(let index=0;index<=dayLimit;index++,date=date.add({days:1})){
  const span=window(date,clock);if(!span)continue;
  const begin=Math.max(start,span[0]),available=Math.max(0,span[1]-begin);
  if(remaining<=available)return Temporal.Instant.fromEpochMilliseconds(begin+remaining).toString();
  remaining-=available;
 }
 throw Error('Слишком большой период расчёта таймера.');
}
