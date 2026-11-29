import {z} from 'zod';
const style=z.enum(['default','raw','name','id','email','description','json','url']).default('default');
export const automationTextFormatSchema=z.object({marks:z.array(z.enum(['bold','italic','underline','strike','code'])).max(5).optional(),href:z.string().max(2000).refine(v=>{try{const url=new URL(v);return ['https:','http:','mailto:'].includes(url.protocol)&&!url.username&&!url.password;}catch{return false;}},'Укажите безопасную ссылку.').optional(),block:z.enum(['paragraph','bullet','number','quote','pre','h1','h2','h3']).optional()}).strict();
export type AutomationTextFormat=z.infer<typeof automationTextFormatSchema>;
export const automationReferenceSchema=z.discriminatedUnion('source',[
 z.object({source:z.literal('task'),property:z.enum(['task','author','assignee','start','due','created','custom']),field:z.string().min(1).max(200).optional(),style}).strict(),
 z.object({source:z.literal('project'),property:z.enum(['project','section']),style}).strict(),
 z.object({source:z.literal('run'),property:z.enum(['actor','date']),style}).strict(),
 z.object({source:z.literal('request'),path:z.array(z.union([z.string().max(200),z.number().int().nonnegative().max(100000)])).max(10),style}).strict(),
 z.object({source:z.literal('step'),step:z.string().uuid(),property:z.enum(['task','comment','text','start','due','created']),style}).strict(),
]);
export const automationTemplateSchema=z.object({parts:z.array(z.union([
 z.object({literal:z.string().max(30000),format:automationTextFormatSchema.optional()}).strict(),z.object({reference:automationReferenceSchema,format:automationTextFormatSchema.optional()}).strict(),
])).min(1).max(100)}).strict();
export const automationBindingsSchema=z.object({text:automationTemplateSchema.optional(),title:automationTemplateSchema.optional(),description:automationTemplateSchema.optional(),member:automationTemplateSchema.optional(),assignee:automationTemplateSchema.optional(),date:automationTemplateSchema.optional(),due:automationTemplateSchema.optional(),start:automationTemplateSchema.optional(),value:automationTemplateSchema.optional()}).strict().refine(v=>Object.keys(v).length>0,'Добавьте переменную.');
export type AutomationReference=z.infer<typeof automationReferenceSchema>;
export type AutomationTemplate=z.infer<typeof automationTemplateSchema>;
export type AutomationBindings=z.infer<typeof automationBindingsSchema>;
export type AutomationBindingTarget=keyof AutomationBindings;
export const automationBindingTargets:Record<string,AutomationBindingTarget[]>={
 title:['text'],description:['text'],comment:['text'],assign:['member'],date:['date'],field:['value'],
 'create-task':['title','description','assignee','due','start'],'project-title':['text'],'project-owner':['member'],'project-date':['date'],
};
export function automationReferenceStyles(r:AutomationReference){
 if(r.source==='request')return ['default','raw','json'];
 if(r.source==='task'&&['author','assignee'].includes(r.property)||r.source==='run'&&r.property==='actor')return ['default','url','name','email','id','raw'];
 if(r.source==='task'&&r.property==='task'||r.source==='step'&&r.property==='task')return ['default','url','name','description','id','raw'];
 if(r.source==='project'&&r.property==='project')return ['default','url','name','id','raw'];
 return ['default','raw'];
}
