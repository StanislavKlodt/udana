import type {Task,WorkData} from './work-types';
import {completeOrder} from './task-order';

export type TaskListRow={task:Task;depth:number;childCount:number;expanded:boolean;rootIndex:number};
export type ListExpansion={listSubtasksExpanded:boolean;listSubtaskOverrides:Record<string,boolean>};

// Project membership and filters select roots. Expanding a root reveals its
// separate subtasks without assigning them the parent's project or assignee.
export function taskListChildren(data:WorkData){
 const children=new Map<string,Task[]>();
 for(const task of data.tasks)if(task.parent_id&&!task.deleted){
  const siblings=children.get(task.parent_id)||[];siblings.push(task);children.set(task.parent_id,siblings);
 }
 for(const [parent,siblings] of children){
  siblings.sort((a,b)=>a.created.localeCompare(b.created)||a.id.localeCompare(b.id));
  const order=completeOrder(data.taskOrders?.['subtasks:'+parent]?.ids||[],siblings.map(t=>t.id),data.taskDetails?.[parent]?.subtaskOrder||[]);
  const ranks=new Map(order.map((id,i)=>[id,i]));siblings.sort((a,b)=>ranks.get(a.id)!-ranks.get(b.id)!);
 }
 return children;
}

export function taskListRows(roots:Task[],children:Map<string,Task[]>,settings:ListExpansion):TaskListRow[]{
 const rows:TaskListRow[]=[];
 const visit=(task:Task,depth:number,rootIndex:number,path:Set<string>)=>{
  if(path.has(task.id))return;
  const nextPath=new Set(path);nextPath.add(task.id);
  const siblings=task.deleted||depth>=50?[]:(children.get(task.id)||[]).filter(t=>!nextPath.has(t.id));
  const expanded=!!siblings.length&&(settings.listSubtaskOverrides[task.id]??(depth===0&&settings.listSubtasksExpanded));
  rows.push({task,depth,childCount:siblings.length,expanded,rootIndex});
  if(expanded)for(const child of siblings)visit(child,depth+1,rootIndex,nextPath);
 };
 // A subtask explicitly linked into a project keeps its independent row too.
 // Its inline occurrence has a different depth; neither changes membership.
 roots.forEach((task,index)=>visit(task,0,index,new Set()));return rows;
}
