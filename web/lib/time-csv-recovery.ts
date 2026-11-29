import {z} from 'zod';
import {timeCsvInputSchema} from './time-csv-schema';
export const timeCsvRecoverySchema=z.object({version:z.literal(1),account:z.string().min(1),name:z.string().max(300),encoding:z.enum(['utf-8','windows-1251','utf-16le']),csvHash:z.string().regex(/^[a-f0-9]{64}$/),hash:z.string().regex(/^[a-f0-9]{64}$/),input:timeCsvInputSchema.omit({csv:true})}).strict();
export type TimeCsvRecovery=z.infer<typeof timeCsvRecoverySchema>;
export function readTimeCsvRecovery(text:string|null,account:string,project:string){try{const r=timeCsvRecoverySchema.parse(JSON.parse(text||'null'));return r.account===account&&r.input.project===project?r:null;}catch{return null;}}
