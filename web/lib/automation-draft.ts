import {automationDateDraftSchema,automationDateRangeDraftSchema} from './automation-date-types';
import {z} from 'zod';
import {automationActionSchema,automationConditionBaseSchema,automationDefinitionBaseSchema,automationDefinitionSchema,automationTriggerBaseSchema,type AutomationAction} from './automation-types';

type DraftAction<T=AutomationAction>=T extends AutomationAction?Pick<T,'id'|'type'>&Partial<Omit<T,'id'|'type'>>:never;
const actionOptions=automationActionSchema.options.map(s=>{
 const partial=s.partial().extend({id:s.shape.id,type:s.shape.type});
 if(s.shape.type.value==='date')return partial.extend({dates:automationDateRangeDraftSchema.optional(),time:z.string().max(5).nullable().optional()});
 if(s.shape.type.value==='title'||s.shape.type.value==='project-title')return partial.extend({text:z.string().max(300).optional()});
 if(s.shape.type.value==='comment')return partial.extend({text:z.string().max(15000).optional()});
 if(s.shape.type.value==='create-task')return partial.extend({title:z.string().max(300).optional(),dueSpec:automationDateDraftSchema.nullable().optional(),startSpec:automationDateDraftSchema.nullable().optional(),startTime:z.string().max(5).nullable().optional(),dueTime:z.string().max(5).nullable().optional()});
 return partial;
});
const draftAction=z.union(actionOptions as unknown as [z.ZodType<DraftAction>,z.ZodType<DraftAction>,...z.ZodType<DraftAction>[]]);
const conditions=z.array(automationConditionBaseSchema.partial().extend({id:z.string().uuid()})).max(20);
// Drafts retain selected nodes while their required controls are still empty.
// Publication always goes through the separate complete definition schema.
export const automationDraftSchema=automationDefinitionBaseSchema.extend({
 name:z.string().trim().max(100),
 triggers:z.array(automationTriggerBaseSchema).max(20),
 conditions:conditions.default([]),
 branches:z.array(z.object({id:z.string().uuid(),name:z.string().max(200).default(''),otherwise:z.boolean().default(false),conditionMode:z.enum(['all','any']).default('all'),conditions:conditions.default([]),actions:z.array(draftAction).max(20)}).strict()).max(20),
}).superRefine((v,c)=>{
 const ids=[...v.triggers.map(t=>t.id),...v.conditions.map(t=>t.id),...v.branches.flatMap(b=>[b.id,...b.conditions.map(t=>t.id),...b.actions.flatMap(t=>[t.id,...(t.scope?.conditions||[]).map(c=>c.id)])])];
 if(new Set(ids).size!==ids.length)c.addIssue({code:'custom',message:'Элементы правила должны иметь уникальные идентификаторы.'});
 if(v.branches.reduce((n,b)=>n+b.actions.length,0)>20)c.addIssue({code:'custom',message:'В правиле не более двадцати действий.'});
 if(new TextEncoder().encode(JSON.stringify(v)).byteLength>900000)c.addIssue({code:'custom',message:'Содержимое правила не может превышать 900 КБ.'});
});
export type AutomationDraft=z.infer<typeof automationDraftSchema>;
// Compare normalized meanings, not JSON key order or omitted default controls.
export function hasAutomationDraftChanges(draft:AutomationDraft,published:unknown){
 if(published===null)return false;
 const a=automationDefinitionSchema.safeParse(draft),b=automationDefinitionSchema.safeParse(published);
 if(!a.success||!b.success)return true;
 const canonical=(value:unknown):unknown=>Array.isArray(value)?value.map(canonical):value!==null&&typeof value==='object'?Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,canonical(v)])):value;
 return JSON.stringify(canonical(a.data))!==JSON.stringify(canonical(b.data));
}
export type ProjectAutomation={id:string;projectId:string;owner:string;version:number;definition:AutomationDraft;published:import('./automation-types').AutomationDefinition|null;publishedVersion:number|null;enabled:boolean;deleted:boolean;activatedAt:string|null;updated:string};
