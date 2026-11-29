import {type DependencyEdge,dependencyLabel} from './dependency-types';
export type Dependency=DependencyEdge;
/** Collapse both sides of dependency edges; never silently discard a cycle. */
export function mergeDependencyPlan(edges:Dependency[],source:string,target:string){
 if(source===target)throw Error('Нельзя объединить задачу с самой собой.');
 const unique=new Map<string,Dependency>();
 for(const edge of edges){const task_id=edge.task_id===source?target:edge.task_id,depends_on=edge.depends_on===source?target:edge.depends_on;if(task_id!==depends_on){const key=JSON.stringify([task_id,depends_on]),previous=unique.get(key);if(previous&&(previous.type||'FS')!==(edge.type||'FS'))throw Error('При объединении совпадут связи разных типов: '+dependencyLabel(previous.type)+' и '+dependencyLabel(edge.type)+'. Сначала согласуйте типы связей.');unique.set(key,{...edge,task_id,depends_on});}}
 const result=[...unique.values()],adj=new Map<string,string[]>();
 for(const edge of result){let next=adj.get(edge.task_id);if(!next){next=[];adj.set(edge.task_id,next);}next.push(edge.depends_on);}
 const colors=new Map<string,number>();
 for(const start of adj.keys()){
  if(colors.get(start)===2)continue;
  const stack:{id:string;index:number}[]=[{id:start,index:0}];colors.set(start,1);
  while(stack.length){const frame=stack[stack.length-1],next=adj.get(frame.id)||[];if(frame.index>=next.length){colors.set(frame.id,2);stack.pop();continue;}const child=next[frame.index++];if(colors.get(child)===1)throw Error('Объединение создаст замкнутую зависимость. Сначала измените зависимые элементы.');if(colors.get(child)!==2){colors.set(child,1);stack.push({id:child,index:0});}}
 }
 return result;
}
export function mergeTags(source:string,target:string){return [...new Set([target,source].flatMap(v=>v.split(',').map(v=>v.trim()).filter(Boolean)))].join(', ');}
