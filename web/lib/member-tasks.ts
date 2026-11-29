import type {WorkData,Task} from './work-types';
export type MemberTaskTab='all'|'assigned'|'collaborating';
export function memberTasks(data:WorkData,memberId:string,tab:MemberTaskTab='all',includeCompleted=false):Task[]{
 return data.tasks.filter(t=>!t.deleted&&t.assignee===memberId&&(includeCompleted||!t.completed)&&
  (tab==='all'||tab==='assigned'&&!!data.taskDetails?.[t.id]?.assignedBy?.includes(data.me.id)||
   tab==='collaborating'&&!!data.taskDetails?.[t.id]?.collaborators.includes(data.me.id)))
  .sort((a,b)=>((a.due||'9999-12-31')+'T'+(data.taskDetails?.[a.id]?.dueTime||'23:59')).localeCompare((b.due||'9999-12-31')+'T'+(data.taskDetails?.[b.id]?.dueTime||'23:59'))||a.created.localeCompare(b.created));
}
export function memberProjects(data:WorkData,memberId:string){
 const assigned=new Set(memberTasks(data,memberId,'all',true).map(t=>t.id));
 const projectIds=new Set(data.links.filter(l=>assigned.has(l.task_id)).map(l=>l.project_id));
 return data.projects.filter(p=>!p.archived&&projectIds.has(p.id));
}
