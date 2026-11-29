import {z} from 'zod';
import {trackingKey} from './time-tracking';
import {parseCsv} from './csv-document';
export const parseTimeCsv=(csv:string,separator:'auto'|','|';'|'\t'='auto')=>parseCsv(csv,separator,{rows:50000,characters:20_000_000});
export const timeCsvTargets=['ignore','entryId','taskId','taskName','member','project','day','duration','milliseconds','description','source'] as const;
export const timeCsvMappingSchema=z.object({column:z.number().int().min(0).max(199),target:z.enum(timeCsvTargets)}).strict();
const aliases=z.record(trackingKey.nullable()).default({}).refine(v=>Object.keys(v).length<=20000);
export const timeCsvInputSchema=z.object({project:trackingKey,importId:z.string().uuid(),namespace:trackingKey.default('work'),csv:z.string().max(20_000_000),separator:z.enum(['auto',',',';','\t']).default('auto'),dateOrder:z.enum(['mdy','dmy']).default('mdy'),mapping:z.array(timeCsvMappingSchema).min(1).max(200).refine(v=>new Set(v.map(m=>m.column)).size===v.length),members:aliases,tasks:aliases,projects:aliases,taskImportId:z.string().uuid().optional(),replaceAggregates:z.boolean().default(false)}).strict();
export type TimeCsvInput=z.infer<typeof timeCsvInputSchema>;
export type TimeCsvMapping=z.infer<typeof timeCsvMappingSchema>;
export function inferTimeCsvMapping(headers:string[]):TimeCsvMapping[]{
 const aliases:Record<string,TimeCsvMapping['target']>={'time entry id':'entryId','entry id':'entryId','task id':'taskId','task name':'taskName','employee':'member','employee email':'member','employee id':'member','user':'member','user email':'member','date':'day','entered on':'day','duration':'duration','duration (ms)':'milliseconds','description':'description','source':'source','project':'project','project id':'project','дата':'day','сотрудник':'member','задача':'taskName','длительность':'duration','описание':'description'};
 const keys=headers.map(h=>h.trim().toLowerCase()),used=new Set<string>();return keys.map((key,column)=>{let target=aliases[key]||'ignore';if(target==='member'&&key!=='employee id'&&keys.includes('employee id')||target==='member'&&!['employee id','employee email'].includes(key)&&keys.includes('employee email')||target==='project'&&key==='project'&&keys.includes('project id'))target='ignore';if(target!=='ignore'){if(used.has(target))target='ignore';else used.add(target);}return {column,target};});
}
