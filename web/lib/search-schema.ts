import {z} from 'zod';
import {filterRuleSchema} from './filter-schema';
const id=z.string().max(200),ids=z.array(id).max(100).default([]);
const rule=filterRuleSchema;
export const searchRequestSchema=z.object({
 text:z.string().max(1000).default(''),category:z.enum(['all','tasks','projects','people','portfolios','messages','tags']).default('all'),preset:z.enum(['created','assigned','completed','deleted']).optional(),
 owner:id.default('all'),project:id.default('all'),collaborator:id.default('all'),status:z.enum(['all','open','done']).default('all'),rules:z.array(rule).max(12).default([]),
 titleOnly:z.boolean().default(false),includeSubtasks:z.boolean().default(true),kinds:z.array(z.enum(['default_task','milestone','approval'])).max(3).default(['default_task','milestone','approval']),
 locationMode:z.enum(['any','all','exclude','none']).default('any'),locationIds:ids,locationOwner:id.default('all'),locationMembers:ids,portfolioIds:ids,assignees:ids,collaborators:ids,
 assignedBy:id.default('all'),commentedBy:id.default('all'),likedBy:id.default('all'),attachments:z.enum(['all','yes','no']).default('all'),
 dependency:z.enum(['all','blocked','blocking','none']).default('all'),dependencyTask:id.default('all'),
 customRules:z.array(z.object({field:id,operator:z.enum(['is','not','contains','empty','not-empty']),value:z.string().max(500)})).max(12).default([]),
 sort:z.enum(['relevance','assignee','project','due','updated','created','completed','likes','title']).default('relevance'),direction:z.enum(['asc','desc']).default('asc'),view:z.enum(['list','calendar']).default('list'),
});
export type SearchRequest=z.infer<typeof searchRequestSchema>;
export type SearchCategory=SearchRequest['category'];
export const savedSearchSchema=z.object({id,name:z.string().trim().min(1).max(100),request:searchRequestSchema});
export type SavedSearch=z.infer<typeof savedSearchSchema>;
export function parseSearch(value:unknown):SearchRequest{return searchRequestSchema.parse(value);}
export function searchFromUrl(url:string):SearchRequest|null{try{const raw=new URL(url).searchParams.get('search');return raw&&raw.length<=24000?parseSearch(JSON.parse(raw)):null;}catch{return null;}}
export function searchUrl(url:string,request:SearchRequest){const next=new URL(url);next.searchParams.set('screen','search');next.searchParams.set('search',JSON.stringify(parseSearch(request)));next.searchParams.delete('task');return next;}
