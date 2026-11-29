import {z} from 'zod';
import {businessDays,everyDay,workDays} from './work-schedule';

export const workingDayModeSchema=z.enum(['business','every','custom']);
export type WorkingDayMode=z.infer<typeof workingDayModeSchema>;
const clock=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const workHoursIntervalSchema=z.object({start:clock,end:clock}).strict().refine(v=>v.start<v.end,{message:'Начало рабочего дня должно быть раньше окончания.'});
export type WorkHoursInterval=z.infer<typeof workHoursIntervalSchema>;
export const workHoursSchema=z.object({enabled:z.boolean(),timeZone:z.string().min(1).max(100).refine(zone=>{try{new Intl.DateTimeFormat('en',{timeZone:zone});return true;}catch{return false;}},{message:'Часовой пояс не найден.'}),intervals:z.record(z.string().regex(/^[0-6]$/),workHoursIntervalSchema.nullable())}).strict();
export type ProjectWorkHours=z.infer<typeof workHoursSchema>;
export type ProjectScheduleSettings={workingDays?:number[];workingDayMode?:WorkingDayMode;workHours?:ProjectWorkHours;scheduleVersion?:number};
export const defaultWorkInterval:WorkHoursInterval={start:'09:00',end:'17:00'};
export const scheduleSettingKeys=['workingDays','workingDayMode','workHours','dependencyShift','dependencyDirection'] as const;
export function inferredDayMode(days:readonly number[]):WorkingDayMode{return days.length===7?'every':days.length===5&&businessDays.every(d=>days.includes(d))?'business':'custom';}
export function projectDayMode(settings:ProjectScheduleSettings):WorkingDayMode{return settings.workingDayMode||inferredDayMode(workDays(settings.workingDays));}
export function projectWorkHours(settings:ProjectScheduleSettings,zone='UTC'):ProjectWorkHours{
 const days=workDays(settings.workingDays),hours=settings.workHours;
 return {enabled:hours?.enabled||false,timeZone:hours?.timeZone||zone,intervals:Object.fromEntries(days.map(d=>[d,hours&&Object.hasOwn(hours.intervals,d)?hours.intervals[d]:{...defaultWorkInterval}]))};
}
// The settings writer owns the project row lock. A stale UI must not replace another member's schedule.
export function mergeProjectSchedule(current:ProjectScheduleSettings,patch:ProjectScheduleSettings):ProjectScheduleSettings{
 if(patch.scheduleVersion!==undefined&&patch.scheduleVersion!==(current.scheduleVersion||0))throw Error('Рабочий график уже изменён коллегой. Откройте настройки заново.');
 const days=[...workDays(patch.workingDays||current.workingDays)],mode=patch.workingDayMode||(patch.workingDays?inferredDayMode(days):projectDayMode(current));
 if(mode==='business'&&(days.length!==5||!businessDays.every(d=>days.includes(d)))||mode==='every'&&days.length!==7)throw Error('Режим рабочего графика не совпадает с выбранными днями.');
 let hours=patch.workHours?workHoursSchema.parse(patch.workHours):projectWorkHours({...current,workingDays:days});
 if(!patch.workHours&&patch.workingDays&&mode!=='custom'){const first=hours.intervals[days[0]];hours={...hours,intervals:Object.fromEntries(days.map(d=>[d,first]))};}
 if(patch.workHours&&(Object.keys(hours.intervals).length!==days.length||days.some(d=>!Object.hasOwn(hours.intervals,d))))throw Error('Укажите рабочие часы для каждого выбранного дня.');
 if(mode!=='custom'&&new Set(days.map(d=>JSON.stringify(hours.intervals[d]))).size>1)throw Error('Для разных рабочих часов выберите свой график.');
 return {workingDays:days,workingDayMode:mode,...(current.workHours||patch.workHours?{workHours:hours}:{}),scheduleVersion:(current.scheduleVersion||0)+1};
}
const minute=(time:string)=>Number(time.slice(0,2))*60+Number(time.slice(3));
const asClock=(value:number)=>String(Math.floor(value/60)).padStart(2,'0')+':'+String(value%60).padStart(2,'0');
// Observed in Asana: an invalid edited endpoint adjusts its opposite by one hour;
// empty opposite endpoints use the edge of the day. Clearing either clears both.
export function editWorkInterval(interval:WorkHoursInterval|null,field:'start'|'end',value:string):WorkHoursInterval|null{
 if(!value)return null;
 clock.parse(value);
 const next={start:interval?.start||'00:00',end:interval?.end||'23:59',[field]:value};
 if(next.start>=next.end){if(field==='start'){if(value==='23:59'){next.start='23:58';next.end='23:59';}else next.end=asClock(Math.min(1439,minute(value)+60));}else{if(value==='00:00'){next.start='00:00';next.end='00:01';}else next.start=asClock(Math.max(0,minute(value)-60));}}
 return next;
}
export function changeWorkDays(settings:ProjectScheduleSettings,mode:WorkingDayMode,selected?:number[]):ProjectScheduleSettings{
 const oldDays=workDays(settings.workingDays),days=mode==='business'?[...businessDays]:mode==='every'?[...everyDay]:selected||[...oldDays];
 const hours=projectWorkHours(settings),first=hours.intervals[oldDays[0]];
 return {workingDays:days,workingDayMode:mode,workHours:{...hours,intervals:Object.fromEntries(days.map(d=>[d,mode==='custom'?(Object.hasOwn(hours.intervals,d)?hours.intervals[d]:{...defaultWorkInterval}):first]))}};
}
