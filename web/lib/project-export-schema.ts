import {z} from 'zod';
import {trackingDate} from './time-tracking';
export const projectExportSchema=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('tasks'),project:z.string().min(1).max(200),format:z.enum(['csv','xlsx']).default('csv'),fields:z.enum(['project','all']).default('project')}).strict(),
 z.object({kind:z.literal('time'),project:z.string().min(1).max(200),format:z.literal('csv').default('csv'),from:trackingDate.optional(),to:trackingDate.optional(),includeUnassigned:z.boolean().default(false)}).strict(),
]).superRefine((v,ctx)=>{if(v.kind==='time'&&v.from&&v.to&&v.from>v.to)ctx.addIssue({code:'custom',message:'Начало периода позже окончания.'});});
export type ProjectExportRequest=z.infer<typeof projectExportSchema>;
