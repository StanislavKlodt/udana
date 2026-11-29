import {z} from 'zod';
import {trackingDate,trackingKey} from './time-tracking';
export const reportGroupSchema=z.union([z.enum(['member','assignee','date','project','section']),z.string().regex(/^custom:[A-Za-z0-9._-]{1,180}$/)]);
const optionalDay=z.union([z.literal(''),trackingDate]);
export const timeChartSchema=z.object({
 id:z.string().uuid(),name:z.string().trim().min(1).max(100),measure:z.enum(['actual','estimated']),group:reportGroupSchema,
 style:z.enum(['bar','line','donut','pie','number']).default('bar'),from:optionalDay.default(''),to:optionalDay.default(''),
 members:z.array(trackingKey).max(200).default([]),project:trackingKey.default('all'),includeSubtasks:z.boolean().default(true),labels:z.boolean().default(true),
}).refine(c=>!c.from||!c.to||c.from<=c.to,'Начало периода позже конца.').refine(c=>c.measure==='actual'||c.group!=='member','Оценка относится к исполнителю задачи.');
export type TimeChart=z.infer<typeof timeChartSchema>;
export type TimeReportFact={task:string;member:string;project:string|null;day:string;milliseconds:number;entries:number};
export type TimeReportReply={accountId:string;available:boolean;facts:TimeReportFact[]};
export const timeReportReplySchema=z.object({accountId:trackingKey,available:z.boolean(),facts:z.array(z.object({task:trackingKey,member:trackingKey,project:trackingKey.nullable(),day:trackingDate,milliseconds:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),entries:z.number().int().positive().max(Number.MAX_SAFE_INTEGER)})).max(50000)});
export type TimeReportBucket={id:string;label:string;milliseconds:number;entries:number;tasks:string[];facts:TimeReportFact[];member?:string};
export const timeReportRequestSchema=z.object({taskIds:z.array(trackingKey).max(20000).transform(ids=>[...new Set(ids)]),from:optionalDay.default(''),to:optionalDay.default(''),member:trackingKey.nullable().default(null),project:trackingKey.nullable().default(null)}).strict().refine(r=>!r.from||!r.to||r.from<=r.to);
