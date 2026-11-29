import {z} from 'zod';

export const maxTrackedMinutes=10_000_000;
export const trackingKey=z.string().regex(/^[A-Za-z0-9._-]{1,200}$/);
export const trackingDate=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>!isNaN(Date.parse(v+'T12:00:00Z'))&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v);
export const trackingZone=z.string().max(100).refine(v=>{try{new Intl.DateTimeFormat('en',{timeZone:v});return true;}catch{return false;}});
const version=z.number().int().nonnegative(),requestId=z.string().uuid();
const entryValues={durationMinutes:z.number().int().positive().max(maxTrackedMinutes),enteredOn:trackingDate,member:trackingKey,project:trackingKey.nullable(),description:z.string().trim().max(3000)};
export const timeEntryChangeSchema=z.discriminatedUnion('operation',[
 z.object({operation:z.literal('entry.create'),id:z.string().uuid(),task:trackingKey,...entryValues}).strict(),
 z.object({operation:z.literal('entry.update'),id:z.string().uuid(),...entryValues,durationMinutes:entryValues.durationMinutes.optional(),version}).strict(),
 z.object({operation:z.enum(['entry.delete','entry.restore']),id:z.string().uuid(),version}).strict(),
]);
export type TimeEntryChange=z.infer<typeof timeEntryChangeSchema>;
export const timeTrackingCommandSchema=z.discriminatedUnion('operation',[
 z.object({operation:z.literal('journal.save'),task:trackingKey,changes:z.array(timeEntryChangeSchema).min(1).max(100).refine(changes=>new Set(changes.map(c=>c.id)).size===changes.length,'Одна запись может быть изменена только один раз.'),requestId}).strict(),
 z.object({operation:z.literal('estimate.set'),task:trackingKey,minutes:z.number().int().nonnegative().max(maxTrackedMinutes).nullable(),version,requestId}).strict(),
 z.object({operation:z.literal('entry.create'),id:z.string().uuid(),task:trackingKey,...entryValues,requestId}).strict(),
 z.object({operation:z.literal('entry.update'),id:z.string().uuid(),...entryValues,version,requestId}).strict(),
 z.object({operation:z.literal('entry.delete'),id:z.string().uuid(),version,requestId}).strict(),
 z.object({operation:z.literal('entry.restore'),id:z.string().uuid(),version,requestId}).strict(),
 z.object({operation:z.literal('session.start'),id:z.string().uuid(),task:trackingKey,project:trackingKey.nullable(),timeZone:trackingZone,version,requestId}).strict(),
 z.object({operation:z.enum(['session.stop','session.cancel']),id:z.string().uuid(),version,requestId}).strict(),
]);
export type TimeTrackingCommand=z.infer<typeof timeTrackingCommandSchema>;
export type TimeEntry={id:string;task:string;member:string;createdBy:string;project:string|null;durationMilliseconds:number;durationMinutes:number;enteredOn:string;description:string;version:number;deleted:boolean;source:'manual'|'stopwatch';createdAt:string;updatedAt:string};
export type WorkSession={id:string;member:string;task:string;project:string|null;timeZone:string;startedAt:string;state:'running'|'stopped'|'cancelled';version:number};
export type TimeEstimate={task:string;minutes:number|null;version:number};
export function elapsedWorkTime(session:WorkSession,now:string){
 const start=Date.parse(session.startedAt),end=Date.parse(now);
 if(!Number.isFinite(start)||!Number.isFinite(end))throw Error('Некорректная отметка времени.');
 return session.state==='running'?Math.max(0,Math.min(maxTrackedMinutes*60000,end-start)):0;
}
export function enteredOnInZone(instant:string,zone:string){
 const date=new Date(instant);if(!Number.isFinite(date.getTime()))throw Error('Некорректная дата.');trackingZone.parse(zone);
 const parts=new Intl.DateTimeFormat('en',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
 const value=(type:string)=>parts.find(p=>p.type===type)!.value;
 return trackingDate.parse(value('year')+'-'+value('month')+'-'+value('day'));
}
// Minutes are the public entry unit; elapsed milliseconds remain exact so
// several short stopwatch runs do not lose their combined time.
export function trackedMinutes(milliseconds:number){return Math.floor(milliseconds/60000);}
export function formatTrackedTime(milliseconds:number,seconds=false){
 if(!Number.isSafeInteger(milliseconds)||milliseconds<0)throw Error('Некорректная длительность.');
 const whole=Math.floor(milliseconds/(seconds?1000:60000)),hours=Math.floor(whole/(seconds?3600:60)),minutes=Math.floor(whole/(seconds?60:1))%60;
 return hours+':'+String(minutes).padStart(2,'0')+(seconds?':'+String(whole%60).padStart(2,'0'):'');
}
export function trackedTimeLabel(milliseconds:number){
 if(!Number.isSafeInteger(milliseconds)||milliseconds<0)throw Error('Некорректная длительность.');
 const minutes=Math.floor(milliseconds/60000),hours=Math.floor(minutes/60);
 return hours?hours+'ч '+String(minutes%60).padStart(2,'0')+'мин':minutes+'мин';
}
export function parseTrackedMinutes(input:string){
 const text=input.trim().toLowerCase();let result:number;
 if(/^\d+(?:[.,]\d+)?$/.test(text))result=Number(text.replace(',','.'))*60;
 else if(/^\d+:\d{2}$/.test(text)){const [h,m]=text.split(':').map(Number);if(m>59)throw Error('Минуты должны быть от 00 до 59.');result=h*60+m;}
 else {const match=text.match(/^(?:(\d+)\s*(?:hr|h|ч|час(?:а|ов)?))?\s*(?:(\d+)\s*(?:min|m|мин(?:ут(?:а|ы)?)?))?$/);if(!match||!match[1]&&!match[2])throw Error('Введите часы и минуты, например 1:30 или 1ч 30мин.');result=Number(match[1]||0)*60+Number(match[2]||0);}
 if(!Number.isSafeInteger(result)||result<0||result>maxTrackedMinutes)throw Error('Укажите целое количество минут в допустимом диапазоне.');return result;
}
export function rollupTrackedTime(tasks:{id:string;parent_id:string|null;deleted:number}[],estimates:TimeEstimate[],entries:Pick<TimeEntry,'task'|'durationMilliseconds'|'deleted'>[]){
 const live=new Map(tasks.filter(t=>!t.deleted).map(t=>[t.id,t])),children=new Map<string,string[]>(),own=new Map<string,{estimatedMinutes:number;actualMilliseconds:number}>();
 for(const task of live.values()){if(task.parent_id&&live.has(task.parent_id))children.set(task.parent_id,[...children.get(task.parent_id)||[],task.id]);own.set(task.id,{estimatedMinutes:0,actualMilliseconds:0});}
 for(const e of estimates)if(own.has(e.task))own.get(e.task)!.estimatedMinutes=e.minutes||0;
 for(const e of entries)if(!e.deleted&&own.has(e.task))own.get(e.task)!.actualMilliseconds+=e.durationMilliseconds;
 const totals=new Map<string,{estimatedMinutes:number;actualMilliseconds:number}>(),visiting=new Set<string>();
 const visit=(id:string):{estimatedMinutes:number;actualMilliseconds:number}=>{if(totals.has(id))return totals.get(id)!;if(visiting.has(id))throw Error('В подзадачах обнаружен цикл.');visiting.add(id);const sum={...own.get(id)!};for(const child of children.get(id)||[]){const part=visit(child);sum.estimatedMinutes+=part.estimatedMinutes;sum.actualMilliseconds+=part.actualMilliseconds;}visiting.delete(id);totals.set(id,sum);return sum;};
 for(const id of live.keys())visit(id);return {own,totals};
}
