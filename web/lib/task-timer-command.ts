import {z} from 'zod';
import {timerDurationSchema} from './task-timer';
const key=z.string().regex(/^[A-Za-z0-9._-]{1,200}$/);
export const timerCommandSchema=z.object({task:key,field:key,project:key,version:z.number().int().nonnegative(),requestId:z.string().uuid(),operation:z.enum(['start','pause','resume']),duration:timerDurationSchema.optional(),timeZone:z.string().max(100).refine(zone=>{try{new Intl.DateTimeFormat('en',{timeZone:zone});return true;}catch{return false;}}).optional()}).strict().superRefine((v,c)=>{
 if(v.operation==='start'&&v.duration===undefined||v.operation!=='start'&&v.duration!==undefined)c.addIssue({code:'custom',message:'Длительность задаётся только для нового запуска.'});
});
export type TimerCommand=z.infer<typeof timerCommandSchema>;
