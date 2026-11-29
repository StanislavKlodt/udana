import type {WorkData,Task} from './work-types';
import {availableFields,customLabel} from './custom-field-values';
import {defaultViewSettings} from './view-settings';
import {taskDate,filterTasks} from './task-view';
import {parseSearch,type SearchRequest} from './search-schema';
import {taskIdentifierIndex} from './task-identifiers';
export type {SearchRequest,SearchCategory,SavedSearch} from './search-schema';
export const emptySearch=():SearchRequest=>parseSearch({});
export function projectScope(data:WorkData,s:SearchRequest){return data.projects.filter(p=>{
 if(s.project!=='all'&&p.id!==s.project)return false;
 if(s.locationOwner!=='all'&&data.projectDetails?.[p.id]?.owner!==s.locationOwner)return false;
 if(s.locationMembers.some(m=>!data.projectDetails?.[p.id]?.members.includes(m)))return false;
 if(s.portfolioIds.length&&!data.portfolioLinks.some(l=>l.project_id===p.id&&s.portfolioIds.includes(l.portfolio_id)))return false;
 return true;
}).map(p=>p.id);}
export function searchWork(data:WorkData,input:SearchRequest,today:string){
 const s=parseSearch(input),query=s.text.trim().toLocaleLowerCase('ru'),match=(text:string)=>!query||text.toLocaleLowerCase('ru').includes(query),scope=projectScope(data,s);
 const limited=s.project!=='all'||s.locationOwner!=='all'||!!s.locationMembers.length||!!s.portfolioIds.length;
 let eligible=data.tasks.filter(t=>s.preset==='deleted'?!!t.deleted:!t.deleted);
 if(s.preset==='created')eligible=eligible.filter(t=>t.author===data.me.id);
 if(s.preset==='assigned')eligible=eligible.filter(t=>data.taskDetails?.[t.id]?.assignedBy?.includes(data.me.id));
 if(s.preset==='completed')eligible=eligible.filter(t=>!!t.completed&&!!data.taskDetails?.[t.id]?.completedAt&&taskDate(t,'completed',data)>=new Date(Date.parse(today+'T12:00:00Z')-7*86400000).toISOString().slice(0,10));
 eligible=filterTasks(eligible,data,{...defaultViewSettings('search'),status:s.status,owner:s.owner,projectFilter:'all',rules:s.rules},today).filter(t=>{
  const d=data.taskDetails?.[t.id],linked=data.links.filter(l=>l.task_id===t.id).map(l=>l.project_id);
  if(limited&&!linked.some(p=>scope.includes(p)))return false;
  if(s.locationMode==='none'&&linked.length)return false;
  if(s.locationIds.length&&(s.locationMode==='all'?!s.locationIds.every(p=>linked.includes(p)):s.locationMode==='exclude'?s.locationIds.some(p=>linked.includes(p)):!s.locationIds.some(p=>linked.includes(p))))return false;
  if(!s.includeSubtasks&&t.parent_id||!s.kinds.includes((d?.kind||'default_task') as 'default_task'))return false;
  if(s.assignees.length&&!s.assignees.includes(t.assignee||'none'))return false;
  if(s.collaborator!=='all'&&!d?.collaborators.includes(s.collaborator)||s.collaborators.some(m=>!d?.collaborators.includes(m)))return false;
  if(s.assignedBy!=='all'&&!d?.assignedBy?.includes(s.assignedBy))return false;
  if(s.commentedBy!=='all'&&!data.comments.some(c=>c.task_id===t.id&&c.author===s.commentedBy))return false;
  if(s.likedBy!=='all'&&!data.reactions?.some(r=>r.task_id===t.id&&r.target_id===t.id&&r.member_id===s.likedBy&&['👍','like'].includes(r.emoji)))return false;
  const attachments=d?.attachments.filter(a=>!a.deleted).length||0;
  if(s.attachments==='yes'&&!attachments||s.attachments==='no'&&attachments)return false;
  const blocked=data.dependencies?.filter(e=>e.task_id===t.id)||[],blocking=data.dependencies?.filter(e=>e.depends_on===t.id)||[];
  if(s.dependency==='blocked'&&!blocked.length||s.dependency==='blocking'&&!blocking.length||s.dependency==='none'&&(blocked.length||blocking.length))return false;
  if(s.dependencyTask!=='all'&&!(s.dependency==='blocking'?blocking.some(e=>e.task_id===s.dependencyTask):blocked.some(e=>e.depends_on===s.dependencyTask)))return false;
  return s.customRules.every(r=>{const value=d?.customValues?.[r.field],empty=value==null||value===''||Array.isArray(value)&&!value.length,values=Array.isArray(value)?value.map(String):[String(value??'')];return r.operator==='empty'?empty:r.operator==='not-empty'?!empty:r.operator==='not'?!values.includes(r.value):r.operator==='contains'?(()=>{const field=availableFields(data).find(f=>f.id===r.field);return field?customLabel(field,value??null,data).toLocaleLowerCase('ru').includes(r.value.toLocaleLowerCase('ru')):false;})():!r.value||values.includes(r.value);});
 });
 const fields=availableFields(data);
 const identities=taskIdentifierIndex(data);
 const active=new Set(eligible.map(t=>t.id));
 const taskMatch=(t:Task)=>match(t.title)||!s.titleOnly&&((identities.get(t.id)||[]).some(id=>match(id))||match(t.description+' '+t.tags)||fields.some(f=>f.type==='people'&&match(customLabel(f,data.taskDetails?.[t.id]?.customValues?.[f.id]??null,data)))||data.comments.some(c=>c.task_id===t.id&&match(c.body))||data.taskDetails?.[t.id]?.attachments.some(a=>!a.deleted&&match(a.name)));
 const score=(t:Task)=>{const v=t.title.toLocaleLowerCase('ru');return !query?0:(identities.get(t.id)||[]).some(id=>id.toLocaleLowerCase('ru')===query)?-1:v===query?0:v.startsWith(query)?1:v.includes(query)?2:3;};
 const memberName=(id:string|null)=>data.members.find(m=>m.id===id)?.name||'\uffff',likes=(id:string)=>data.reactions?.filter(r=>r.task_id===id&&r.target_id===id&&['👍','like'].includes(r.emoji)).length||0;
 const tasks=eligible.filter(taskMatch).sort((a,b)=>{
  if(s.sort==='relevance')return score(a)-score(b)||b.updated.localeCompare(a.updated)||a.id.localeCompare(b.id);
  const value=(t:Task)=>s.sort==='assignee'?memberName(t.assignee):s.sort==='project'?taskProjects(t,data):s.sort==='completed'?data.taskDetails?.[t.id]?.completedAt||'':s.sort==='likes'?likes(t.id):s.sort==='due'?(t.due?t.due+'T'+(data.taskDetails?.[t.id]?.dueTime||'23:59'):''):t[s.sort as 'due'|'created'|'updated'|'title']||'';
  const av=value(a),bv=value(b);if(av===''||bv==='')return av===''?bv===''?0:1:-1;
  return (typeof av==='number'&&typeof bv==='number'?av-bv:String(av).localeCompare(String(bv),'ru'))*(s.direction==='desc'?-1:1)||a.id.localeCompare(b.id);
 });
 const inLocation=(id:string)=>scope.includes(id)&&s.locationMode!=='none'&&(!s.locationIds.length||(s.locationMode==='exclude'?!s.locationIds.includes(id):s.locationIds.includes(id)));
 const messages=[...data.comments.filter(c=>active.has(c.task_id)&&(s.commentedBy==='all'||c.author===s.commentedBy)&&(s.titleOnly?match(data.tasks.find(t=>t.id===c.task_id)?.title||''):match(c.body))).map(c=>({...c,kind:'comment' as const,title:data.tasks.find(t=>t.id===c.task_id)?.title||'',project_id:null})),...(data.projectMessages||[]).filter(m=>inLocation(m.project_id)&&match(s.titleOnly?m.title:m.title+' '+m.body)&&(s.commentedBy==='all'||m.author===s.commentedBy)).map(m=>({...m,kind:'project' as const,task_id:null}))].sort((a,b)=>b.created.localeCompare(a.created));
 return {tasks,projects:data.projects.filter(p=>inLocation(p.id)&&match(p.name+' '+p.description)),people:data.members.filter(m=>match(m.name+' '+m.email)),portfolios:data.portfolios.filter(p=>match(p.name)),messages,tags:[...new Set(eligible.flatMap(t=>t.tags.split(',').map(v=>v.trim()).filter(Boolean)))].filter(match),eligible};
}
export function taskProjects(t:Task,data:WorkData){return data.projects.filter(p=>data.links.some(l=>l.task_id===t.id&&l.project_id===p.id)).map(p=>p.name).join(', ')||'Без проекта';}
