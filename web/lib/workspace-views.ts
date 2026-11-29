import {isTaskOverdue} from './task-schedule';
import type {WorkData,Task,Notice,ProjectDetails} from './work-types';
import type {ViewSettings} from './view-settings';
import {dateOffset} from './view-settings';
import {businessDays} from './work-schedule';
export const projectStatuses=[['none','Нет обновлений'],['on_track','По плану'],['at_risk','Под угрозой'],['off_track','Отстаёт'],['on_hold','Приостановлен'],['complete','Завершён']] as const;
export function projectTasks(data:WorkData,id:string){const ids=new Set(data.links.filter(l=>l.project_id===id).map(l=>l.task_id));return data.tasks.filter(t=>!t.deleted&&ids.has(t.id));}
export function projectMembers(data:WorkData,id:string){const d=data.projectDetails?.[id];if(d)return data.members.filter(m=>d.members.includes(m.id));const ids=new Set(projectTasks(data,id).flatMap(t=>[t.assignee,t.author]));return data.members.filter(m=>ids.has(m.id));}
export function periodRange(today:string,period:'week'|'month'):[string,string]{if(period==='month')return [today.slice(0,8)+'01',new Date(Date.UTC(Number(today.slice(0,4)),Number(today.slice(5,7)),0)).toISOString().slice(0,10)];const day=(new Date(today+'T12:00:00Z').getUTCDay()+6)%7;return [dateOffset(today,-day),dateOffset(today,6-day)];}
export function calendarDays(anchor:string,mode:'week'|'month',weekends=true){const first=mode==='week'?anchor:anchor.slice(0,8)+'01';const start=periodRange(first,'week')[0];return Array.from({length:mode==='week'?7:42},(_,i)=>dateOffset(start,i)).filter(d=>weekends||![0,6].includes(new Date(d+'T12:00:00Z').getUTCDay()));}
export function isMentioned(n:Notice,data:WorkData){const mentions=(body:string,html?:string|null)=>body.includes('@['+data.me.id+']')||body.includes('@[ '+data.me.id+' ]')||body.includes('@'+data.me.name)||!!html?.includes('data-member-id="'+data.me.id+'"');if(mentions(n.body))return true;if(!/^Добавлен комментарий$/.test(n.body))return false;const comment=data.comments.filter(c=>c.task_id===n.task_id&&c.author===n.author&&Math.abs(Date.parse(c.created)-Date.parse(n.created))<5000).sort((a,b)=>Math.abs(Date.parse(a.created)-Date.parse(n.created))-Math.abs(Date.parse(b.created)-Date.parse(n.created)))[0];return !!comment&&mentions(comment.body,comment.html);}
export function inboxNotices(data:WorkData,tab:string,s:ViewSettings){return data.inbox.filter(n=>{
 const t=data.tasks.find(t=>t.id===n.task_id);if(tab==='archived'?!n.archived:tab==='saved'?!n.saved:tab==='mentioned'?n.archived||!isMentioned(n,data):!!n.archived)return false;
 if(s.inboxFilter==='unread'&&n.seen||s.inboxFilter==='mine'&&t?.assignee!==data.me.id||s.inboxFilter==='assigned'&&!(data.taskDetails?.[t?.id||'']?.assignedBy?.includes(data.me.id)||t?.author===data.me.id)||s.inboxFilter==='mentioned'&&!isMentioned(n,data))return false;
 if(s.inboxAuthor!=='all'&&n.author!==s.inboxAuthor)return false;if(s.inboxProject!=='all'&&!data.links.some(l=>l.task_id===n.task_id&&l.project_id===s.inboxProject)&&!data.projectMessages?.some(m=>m.id===n.id&&m.project_id===s.inboxProject))return false;return true;
 }).sort((a,b)=>s.inboxSort==='relevance'?(a.seen-b.seen)||b.created.localeCompare(a.created):b.created.localeCompare(a.created));}
export function taskStats(tasks:Task[],today:string,data?:WorkData){return {all:tasks.length,done:tasks.filter(t=>t.completed).length,open:tasks.filter(t=>!t.completed).length,late:tasks.filter(t=>isTaskOverdue(t,data,today)).length};}
export function safeResourceUrl(url:string){return /^https?:\/\//i.test(url)||/^\/api\/work\/files\?id=/.test(url);}
export const emptyProjectDetails:ProjectDetails={owner:null,members:[],status:'none',due:null,resources:[],workingDays:businessDays};
