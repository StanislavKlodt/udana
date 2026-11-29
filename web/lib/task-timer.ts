import {z} from 'zod';
import {businessElapsed,businessDeadline,businessClock,type BusinessClock} from './business-time';
import type {ProjectScheduleSettings} from './project-work-hours';

const iso=z.string().datetime({offset:true});
export const timerDurationSchema=z.number().int().min(1000).max(366*86400000);
const clockTime=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const interval=z.object({start:clockTime,end:z.union([clockTime,z.literal('24:00')])}).strict().refine(v=>v.start<v.end).nullable();
export const timerClockSchema=z.object({days:z.array(z.number().int().min(0).max(6)).min(1).max(7).refine(v=>new Set(v).size===v.length),timeZone:z.string().refine(zone=>{try{new Intl.DateTimeFormat('en',{timeZone:zone});return true;}catch{return false;}}),intervals:z.record(z.string().regex(/^[0-6]$/),interval)}).strict().refine(v=>Object.keys(v.intervals).length===v.days.length&&v.days.every(day=>Object.hasOwn(v.intervals,day)));
export const taskTimerSchema=z.object({generation:z.string().uuid(),version:z.number().int().positive(),duration:timerDurationSchema,remaining:z.number().int().nonnegative(),state:z.enum(['running','paused','expired']),anchor:iso,deadline:iso.nullable(),clock:timerClockSchema,updatedBy:z.string().min(1).max(200)}).strict().superRefine((v,c)=>{
 if(v.remaining>v.duration||v.state==='running'&&(!v.deadline||Date.parse(v.deadline)<=Date.parse(v.anchor)||v.remaining===0)||v.state==='paused'&&v.deadline||v.state==='expired'&&(v.remaining!==0||!v.deadline))c.addIssue({code:'custom',message:'Неверное состояние таймера.'});
});
export type TaskTimer=z.infer<typeof taskTimerSchema>;
export type TimerView={state:TaskTimer['state'];remaining:number;deadline:string|null;outsideWorkHours:boolean};
export function timerView(timer:TaskTimer,now:string):TimerView{
 if(Date.parse(now)<Date.parse(timer.anchor))throw Error('Время таймера не может идти назад.');
 if(timer.state!=='running')return {state:timer.state,remaining:timer.remaining,deadline:timer.deadline,outsideWorkHours:false};
 // An expired countdown must not rescan years of calendar windows on every read.
 if(timer.deadline&&Date.parse(now)>=Date.parse(timer.deadline))return {state:'expired',remaining:0,deadline:timer.deadline,outsideWorkHours:false};
 const remaining=Math.max(0,timer.remaining-businessElapsed(timer.anchor,now,timer.clock as BusinessClock));
 const next=new Date(Date.parse(now)+1000).toISOString();
 return {state:remaining===0?'expired':'running',remaining,deadline:timer.deadline,outsideWorkHours:remaining>0&&businessElapsed(now,next,timer.clock as BusinessClock)===0};
}
export function startTaskTimer(duration:number,settings:ProjectScheduleSettings,by:string,now:string,generation=crypto.randomUUID()):TaskTimer{
 timerDurationSchema.parse(duration);const clock=businessClock(settings),deadline=businessDeadline(now,duration,clock);
 return taskTimerSchema.parse({generation,version:1,duration,remaining:duration,state:'running',anchor:now,deadline,clock,updatedBy:by});
}
export function pauseTaskTimer(timer:TaskTimer,by:string,now:string):TaskTimer{
 const view=timerView(timer,now);if(timer.state==='paused'||timer.state==='expired')return timer;
 return {...timer,remaining:view.remaining,state:view.state==='expired'?'expired':'paused',anchor:now,deadline:view.state==='expired'?timer.deadline:null,version:timer.version+1,updatedBy:by};
}
export function resumeTaskTimer(timer:TaskTimer,settings:ProjectScheduleSettings,by:string,now:string):TaskTimer{
 if(timer.state==='running')return timer;if(timer.state==='expired'||!timer.remaining)throw Error('Таймер истёк. Задайте длительность для нового запуска.');
 if(Date.parse(now)<Date.parse(timer.anchor))throw Error('Время таймера не может идти назад.');
 const clock=businessClock(settings),deadline=businessDeadline(now,timer.remaining,clock);
 return {...timer,state:'running',anchor:now,deadline,clock,version:timer.version+1,updatedBy:by};
}
// A schedule edit settles the old interval first, then uses the new schedule.
export function rebaseTaskTimer(timer:TaskTimer,settings:ProjectScheduleSettings,now:string):TaskTimer{
 const view=timerView(timer,now);if(timer.state!=='running')return timer;
 if(view.state==='expired')return {...timer,state:'expired',remaining:0,anchor:now,version:timer.version+1};
 const clock=businessClock(settings),deadline=businessDeadline(now,view.remaining,clock);
 return {...timer,remaining:view.remaining,anchor:now,deadline,clock,version:timer.version+1};
}
export function timerLabel(milliseconds:number){
 const seconds=Math.ceil(Math.abs(milliseconds)/1000),hours=Math.floor(seconds/3600),minutes=Math.floor(seconds%3600/60),rest=seconds%60;
 return (milliseconds<0?'−':'')+String(hours).padStart(2,'0')+':'+String(minutes).padStart(2,'0')+':'+String(rest).padStart(2,'0');
}
