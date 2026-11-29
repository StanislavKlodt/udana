import {z} from 'zod';
import {nativeFieldsSchema} from './field-definition';
import {projectViewsSchema} from './project-views';
import {workingDayModeSchema,workHoursSchema,mergeProjectSchedule} from './project-work-hours';
import {maxTrackedMinutes} from './time-tracking';
import {validTimeField} from './time-fields';

const id=z.string().min(1).max(200),name=z.string().trim().min(1).max(300);
export const templateDate=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>!isNaN(Date.parse(s))&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s);
const nullableDate=templateDate.nullable();
const customValue=z.union([z.string().max(10000),z.number().finite(),z.array(id).max(200),z.null()]);
export const templateTaskSchema=z.object({id,title:name,description:z.string().max(10000),descriptionHtml:z.string().max(50000).nullable(),section:id.nullable(),parent:id.nullable(),assignee:id.nullable(),due:nullableDate,start:nullableDate,dueTime:z.string().regex(/^\d{2}:\d{2}$/).nullable(),startTime:z.string().regex(/^\d{2}:\d{2}$/).nullable(),timeZone:z.string().max(100).nullable(),kind:z.enum(['task','milestone','approval']),priority:z.string().max(100),tags:z.string().max(3000),customValues:z.record(customValue),estimatedMinutes:z.number().int().min(0).max(maxTrackedMinutes).nullable().optional()}).strict();
export const templateSnapshotSchema=z.object({description:z.string().max(10000),color:z.string().regex(/^#[0-9a-fA-F]{6}$/),views:projectViewsSchema,resources:z.array(z.object({name,url:z.string().url().regex(/^https?:\/\//i).max(2000)})).max(100),workingDays:z.array(z.number().int().min(0).max(6)).min(1).max(7),workingDayMode:workingDayModeSchema.optional(),workHours:workHoursSchema.optional(),sections:z.array(z.object({id,name})).min(1).max(100),tasks:z.array(templateTaskSchema).max(200),fields:nativeFieldsSchema,subtaskOrders:z.record(z.array(id).max(200)).default({}),dependencies:z.array(z.object({task:id,predecessor:id,type:z.enum(['FS','SS','FF','SF'])})).max(2000)}).strict().superRefine((v,ctx)=>{
 if(v.workingDayMode||v.workHours)try{mergeProjectSchedule({},v);}catch(e){ctx.addIssue({code:'custom',message:e instanceof Error?e.message:'Неверный рабочий график шаблона.'});}
 const tasks=new Map(v.tasks.map(t=>[t.id,t])),sections=new Set(v.sections.map(s=>s.id));
 if(v.fields.some(f=>!validTimeField(f)))ctx.addIssue({code:'custom',message:'В шаблоне повреждены стандартные поля времени.'});
 if(tasks.size!==v.tasks.length||sections.size!==v.sections.length)ctx.addIssue({code:'custom',message:'Повторяющиеся идентификаторы в шаблоне.'});
 for(const t of v.tasks){if(t.section&&!sections.has(t.section)||t.parent&&!tasks.has(t.parent))ctx.addIssue({code:'custom',message:'Связанный раздел или подзадача отсутствует.'});const seen=new Set([t.id]);let parent=t.parent;while(parent){if(seen.has(parent)){ctx.addIssue({code:'custom',message:'Цикл подзадач.'});break;}seen.add(parent);parent=tasks.get(parent)?.parent||null;}if(t.start&&t.due&&t.start>t.due)ctx.addIssue({code:'custom',message:'Начало позже срока.'});}
 const edges=new Map<string,string[]>();for(const d of v.dependencies)edges.set(d.task,[...(edges.get(d.task)||[]),d.predecessor]);
 const visited=new Set<string>(),active=new Set<string>();const visit=(id:string):boolean=>{if(active.has(id))return false;if(visited.has(id))return true;active.add(id);for(const next of edges.get(id)||[])if(!visit(next))return false;active.delete(id);visited.add(id);return true;};if(v.tasks.some(t=>!visit(t.id)))ctx.addIssue({code:'custom',message:'Цикл зависимостей.'});
 for(const [parent,children] of Object.entries(v.subtaskOrders))if(!tasks.has(parent)||new Set(children).size!==children.length||children.some(id=>tasks.get(id)?.parent!==parent))ctx.addIssue({code:'custom',message:'Неверный порядок подзадач.'});
 for(const d of v.dependencies)if(!tasks.has(d.task)||!tasks.has(d.predecessor)||d.task===d.predecessor)ctx.addIssue({code:'custom',message:'Неверная зависимость.'});
});
export type TemplateSnapshot=z.infer<typeof templateSnapshotSchema>;
export type ProjectTemplate={id:string;name:string;description:string;category:string;owner:string|null;editAccess:'team'|'owner';version:number;deleted:boolean;created:string;updated:string;lastUsed:string|null;sourceProject:string|null;snapshot:TemplateSnapshot};
export type TemplateSummary=Omit<ProjectTemplate,'snapshot'> & {color:string;views:TemplateSnapshot['views'];taskCount:number;sections:string[];fieldNames:string[];builtin:boolean};
export function templateSummary(t:ProjectTemplate):TemplateSummary{const {snapshot,...metadata}=t;return {...metadata,color:snapshot.color,views:snapshot.views,taskCount:snapshot.tasks.length,sections:snapshot.sections.map(s=>s.name),fieldNames:snapshot.fields.map(f=>f.name),builtin:t.id.startsWith('builtin:')};}
export function templateAnchor(s:TemplateSnapshot){return s.tasks.flatMap(t=>[t.start,t.due]).filter((d):d is string=>!!d).sort()[0]||null;}
