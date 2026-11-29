import type {Task,WorkData} from './work-types';
import {completeOrder} from './task-order';
export function importedSubtaskOrder(source:Record<string,unknown>,valid:string[]){
 const task=source.task as Record<string,unknown>|undefined;
 const raw=Array.isArray(source.subtasks)?source.subtasks:Array.isArray(task?.subtasks)?task.subtasks:[];
 const ids=raw.map((item:unknown)=>{if(typeof item==='string')return item;if(item&&typeof item==='object'){const child=item as {gid?:string;id?:string};return child.gid||child.id||'';}return '';});
 const known=new Set(valid);return completeOrder([],valid,ids.map(id=>known.has(id)?id:'asana-'+id));
}
export function orderedSubtasks(data:WorkData,parent:string,settings:{subtaskHideCompleted:boolean;subtaskAssignedToMe:boolean;subtaskSort:'manual'|'assignee'|'due'},fresh:string|null=null){
 const all=data.tasks.filter(t=>t.parent_id===parent&&!t.deleted).sort((a,b)=>a.created.localeCompare(b.created)||a.id.localeCompare(b.id));
 const order=completeOrder(data.taskOrders?.['subtasks:'+parent]?.ids||[],all.map(t=>t.id),data.taskDetails?.[parent]?.subtaskOrder||[]);
 const ranks=new Map(order.map((id,i)=>[id,i])),names=new Map(data.members.map(m=>[m.id,m.name]));
 const children=all.filter(t=>t.id===fresh||(!settings.subtaskHideCompleted||!t.completed)&&(!settings.subtaskAssignedToMe||t.assignee===data.me.id));
 const rank=(t:Task)=>ranks.get(t.id)||0;
 return children.sort((a,b)=>{
  if(settings.subtaskSort==='due')return (a.due||'9999').localeCompare(b.due||'9999')||rank(a)-rank(b);
  if(settings.subtaskSort==='assignee')return Number(!a.assignee)-Number(!b.assignee)||(names.get(a.assignee||'')||'').localeCompare(names.get(b.assignee||'')||'','ru')||rank(a)-rank(b);
  return rank(a)-rank(b);
 });
}
