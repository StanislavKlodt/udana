import {z} from 'zod';
import {savedSearchSchema} from './search-schema';
import {customFieldReference,filterRuleSchema} from './filter-schema';
import {timeChartSchema} from './time-report-schema';
export const groupFieldSchema=z.union([z.enum(['sections','due','start','author','created','updated','completed','assignee','project','priority','status','none']),customFieldReference]);
export const ruleSchema=filterRuleSchema;
export type FilterRule=z.infer<typeof ruleSchema>;

const baseViewSettingsSchema=z.object({
 dashboardTimeCharts:z.array(timeChartSchema).max(30).refine(v=>new Set(v.map(c=>c.id)).size===v.length).default([]),
 listSubtasksExpanded:z.boolean().default(false),
 listSubtaskOverrides:z.record(z.boolean()).refine(v=>Object.keys(v).length<=20000).default({}),
 subtaskHideCompleted:z.boolean().default(false),
 subtaskAssignedToMe:z.boolean().default(false),
 subtaskSort:z.enum(['manual','assignee','due']).default('manual'),
 savedSearches:z.array(savedSearchSchema).max(30).default([]),
 view:z.enum(['list','board','calendar','dashboard','overview','timeline','gantt','files','messages']),
 status:z.enum(['all','open','done','overdue']),
 owner:z.string().max(200),
 dueFilter:z.enum(['all','overdue','today','tomorrow','week','next-week','next-14','none','range']),
 dueFrom:z.string().regex(/^$|^\d{4}-\d{2}-\d{2}$/),
 dueTo:z.string().regex(/^$|^\d{4}-\d{2}-\d{2}$/),
 projectFilter:z.string().max(200),
 priorityFilter:z.enum(['all','high','normal','low']),
 taskType:z.enum(['all','tasks','subtasks']),
 sort:z.enum(['manual','start','due','author','created','updated','completed','likes','title','project','assignee','priority','custom']),
 customSortField:z.string().max(180).default(''),
 sortDirection:z.enum(['asc','desc']),
 group:groupFieldSchema,
 subgroup:groupFieldSchema.default('none'),
 groupDirection:z.enum(['asc','desc']).default('asc'),
 subgroupDirection:z.enum(['asc','desc']).default('asc'),
 showEmptyGroups:z.boolean().default(false),
 rules:z.array(ruleSchema).max(12).default([]),
 comfortable:z.boolean(),
 calendarMode:z.enum(['week','month']).default('week'),
 showWeekends:z.boolean().default(true),
 showMultiDayTasks:z.boolean().default(true),
 calendarColor:z.union([z.enum(['default','none']),customFieldReference]).default('default'),
 calendarUnscheduled:z.boolean().default(false),
 columns:z.array(z.union([z.enum(['assignee','due','projects','collaborators','visibility','author','created','updated','completed','tags','blocked','blocking','attachments']),customFieldReference])).max(100).transform(v=>[...new Set(v)]).default(['assignee','due','projects']),
 columnWidths:z.record(z.number().int().min(80).max(1600)).refine(v=>Object.keys(v).length<=101).default({}),
 homeWidgets:z.array(z.enum(['mine','projects','assigned','people','notebook','mentions','drafts'])).default(['mine','projects','assigned','people']),
 homePeriod:z.enum(['week','month']).default('week'),
 notebook:z.string().max(10000).default(''),
 favoriteProjects:z.array(z.string().max(200)).max(200).default([]),
 projectBrowse:z.enum(['active','archived','all']).default('active'),
 inboxFilter:z.enum(['all','unread','mine','assigned','mentioned']).default('all'),
 inboxAuthor:z.string().max(200).default('all'),
 inboxProject:z.string().max(200).default('all'),
 inboxSort:z.enum(['newest','relevance']).default('newest'),
 inboxCompact:z.boolean().default(false),
 inboxTab:z.enum(['current','saved','archived','mentioned']).default('current'),
 browserMember:z.string().max(200).default('all'),browserOwner:z.string().max(200).default('all'),browserStatus:z.string().max(30).default('all'),browserSort:z.enum(['name','updated']).default('updated'),browserGrid:z.boolean().default(false),
 fileOwner:z.string().max(200).default('all'),fileSort:z.enum(['name','updated']).default('name'),fileGrid:z.boolean().default(true),
 timelineZoom:z.enum(['days','weeks','months']).default('weeks'),
 timelineDependencies:z.boolean().default(true),timelineUnscheduled:z.boolean().default(false),timelineCollapsed:z.array(z.string().max(200)).max(300).default([]),timelineColor:z.union([z.enum(['default','none']),customFieldReference]).default('default'),
 homeProjectOrder:z.enum(['recent','favorite','name']).default('recent'),homeMineTab:z.enum(['open','overdue','done']).default('open'),homeAssignedTab:z.enum(['week','open','overdue','done']).default('week'),
 dashboardWidgets:z.array(z.enum(['status','assignee','sections','completion'])).default(['sections','status','assignee','completion']),
});
export const savedTaskViewSettingsSchema=baseViewSettingsSchema.pick({dashboardTimeCharts:true,listSubtasksExpanded:true,listSubtaskOverrides:true,view:true,status:true,owner:true,dueFilter:true,dueFrom:true,dueTo:true,projectFilter:true,priorityFilter:true,taskType:true,sort:true,customSortField:true,sortDirection:true,group:true,subgroup:true,groupDirection:true,subgroupDirection:true,showEmptyGroups:true,rules:true,comfortable:true,calendarMode:true,showWeekends:true,showMultiDayTasks:true,calendarColor:true,calendarUnscheduled:true,columns:true,columnWidths:true,timelineZoom:true,timelineDependencies:true,timelineUnscheduled:true,timelineCollapsed:true,timelineColor:true,dashboardWidgets:true,fileOwner:true,fileSort:true,fileGrid:true});
export const savedTaskViewSchema=z.object({id:z.string().uuid(),name:z.string().trim().min(1).max(80),icon:z.enum(['list','board','calendar','chart','timeline','star','flag']),settings:savedTaskViewSettingsSchema});
export const viewSettingsSchema=baseViewSettingsSchema.extend({customViews:z.array(savedTaskViewSchema).max(20).default([]),selectedCustomView:z.string().max(40).default('')}).refine(s=>new Set(s.customViews.map(v=>v.id)).size===s.customViews.length&&(!s.selectedCustomView||s.customViews.some(v=>v.id===s.selectedCustomView)),{message:'Проверьте выбранный вид и список вкладок.'});
export type SavedTaskView=z.infer<typeof savedTaskViewSchema>;
export type ViewSettings=z.infer<typeof viewSettingsSchema>;
export function defaultViewSettings(screen:string):ViewSettings {
 if(screen.startsWith('person-tasks:'))return viewSettingsSchema.parse({...defaultViewSettings('mine'),group:'none'});
 return viewSettingsSchema.parse({view:'list',status:screen==='mine'?'open':'all',owner:'all',dueFilter:'all',dueFrom:'',dueTo:'',projectFilter:'all',priorityFilter:'all',taskType:'all',sort:screen==='mine'?'due':'manual',sortDirection:'asc',group:screen==='mine'?'due':'sections',comfortable:false});
}
export function dateOffset(today:string,days:number){const d=new Date(today+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);}
