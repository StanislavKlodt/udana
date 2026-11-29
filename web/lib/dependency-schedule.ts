import type {Task,TaskDetails} from './work-types';
import {everyDay,workingDistance,workingOffset} from './work-schedule';
import {dateOffset} from './view-settings';
import {dependencyEndpoints,type DependencyEdge} from './dependency-types';
export type {DependencyEdge} from './dependency-types';
export type DependencyShift='none'|'maintain'|'consume';
export type DependencyDirection='all'|'downstream';
export const dayDistance=(a:string,b:string)=>Math.round((Date.parse(a+'T12:00:00Z')-Date.parse(b+'T12:00:00Z'))/86400000);
export type ShiftedDate={id:string;due:string;start:string|null;delta:number};
export type ScheduleDateEdit={id:string;version:number;due:string;start:string|null};
export type DependencyOptions={workingDays?:readonly number[];start?:string|null;manual?:Record<string,{due:string;start:string|null}>};
export type SchedulePreview={signature:string;projectId:string|null;mode:DependencyShift;workingDays:number[];warnings?:string[];changes:{id:string;title:string;before:{due:string|null;start:string|null};after:{due:string|null;start:string|null};version:number;timeZone?:string;dueTime?:string|null;startTime?:string|null}[]};

/** Relevant endpoints drive each link. Automatically moved ranges retain working duration. */
export function dependencyDates(tasks:Task[],details:Record<string,Partial<TaskDetails>>,edges:DependencyEdge[],rootId:string,newDue:string|null,mode:DependencyShift,direction:DependencyDirection,options:DependencyOptions={}):ShiftedDate[]{
 const root=tasks.find(t=>t.id===rootId);
 const days=options.workingDays||everyDay,rootStart=Object.hasOwn(options,'start')?options.start:details[rootId]?.start;
 if(!root?.due||!newDue||root.completed||root.deleted||mode==='none'||!Object.keys(options.manual||{}).length&&root.due===newDue&&(rootStart||null)===(details[rootId]?.start||null))return [];
 const eligible=new Map(tasks.filter(t=>!t.deleted&&!t.completed&&t.due).map(t=>[t.id,t]));
 const links=edges.filter(e=>eligible.has(e.task_id)&&eligible.has(e.depends_on));
 const downstream=new Map<string,DependencyEdge[]>(),upstream=new Map<string,DependencyEdge[]>();
 for(const e of links){downstream.set(e.depends_on,[...(downstream.get(e.depends_on)||[]),e]);upstream.set(e.task_id,[...(upstream.get(e.task_id)||[]),e]);}
 const dates=new Map<string,string>([[rootId,newDue]]),starts=new Map<string,string|null>([[rootId,rootStart||null]]);
 const fixed=new Set([rootId,...Object.keys(options.manual||{})]);
 for(const [id,value] of Object.entries(options.manual||{})){if(id!==rootId&&eligible.has(id)){dates.set(id,value.due);starts.set(id,value.start);}}
 const original=(id:string,end:string)=>end==='start'?details[id]?.start||eligible.get(id)!.due!:eligible.get(id)!.due!;
 const endpoint=(id:string,end:string)=>end==='start'?(starts.has(id)?starts.get(id)||dates.get(id)!:details[id]?.start||dates.get(id)||eligible.get(id)!.due!):dates.get(id)||eligible.get(id)!.due!;
 const move=(id:string,end:string,value:string)=>{
  const t=eligible.get(id)!,start=details[id]?.start,duration=workingDistance(t.due!,start||t.due!,days);
  const due=end==='start'?workingOffset(value,duration,days):value;
  dates.set(id,due);starts.set(id,start?workingOffset(due,-duration,days):null);
 };
 if(mode==='maintain'){
  const queue=[...dates.keys()],seen=new Set(queue);
  for(let i=0;i<queue.length;i++){
   const id=queue[i],adjacent=[...(downstream.get(id)||[]),...(direction==='all'?upstream.get(id)||[]:[])];
   for(const edge of adjacent){
    const e=dependencyEndpoints(edge.type),forward=edge.depends_on===id,next=forward?edge.task_id:edge.depends_on;
    const from=forward?e.source:e.target,to=forward?e.target:e.source;
    const delta=workingDistance(endpoint(id,from),original(id,from),days);
    const wanted=delta?workingOffset(original(next,to),delta,days):original(next,to);
    if(seen.has(next)){
     if(endpoint(next,to)!==wanted&&!(Object.keys(options.manual||{}).length&&fixed.has(next)))throw Error('Не удаётся сохранить все промежутки в этой цепочке. Выберите сдвиг при конфликте или измените связи.');
     continue;
    }
    seen.add(next);queue.push(next);if(wanted!==original(next,to))move(next,to,wanted);
   }
  }
 }else{
  // All changed predecessors settle before each successor.
  const indegree=new Map([...eligible.keys()].map(id=>[id,0]));
  for(const e of links)indegree.set(e.task_id,indegree.get(e.task_id)!+1);
  const queue=[...indegree].filter(([,n])=>n===0).map(([id])=>id),ordered:string[]=[];
  for(let i=0;i<queue.length;i++){const id=queue[i];ordered.push(id);for(const e of downstream.get(id)||[]){indegree.set(e.task_id,indegree.get(e.task_id)!-1);if(!indegree.get(e.task_id))queue.push(e.task_id);}}
  if(ordered.length!==eligible.size)throw Error('Замкнутая зависимость задач.');
  for(const id of ordered)for(const edge of downstream.get(id)||[]){
   if(!dates.has(id)||fixed.has(edge.task_id))continue;
   const e=dependencyEndpoints(edge.type),changed=endpoint(id,e.source);
   if(changed<=original(id,e.source))continue;
   const limit=workingOffset(changed,e.gap,days);
   if(endpoint(edge.task_id,e.target)<limit)move(edge.task_id,e.target,limit);
  }
  if(direction==='all')for(const id of ordered.toReversed())for(const edge of upstream.get(id)||[]){
   if(!dates.has(id)||fixed.has(edge.depends_on))continue;
   const e=dependencyEndpoints(edge.type),changed=endpoint(id,e.target);
   if(changed>=original(id,e.target))continue;
   const limit=e.gap?workingOffset(changed,-e.gap,days):workingOffset(dateOffset(changed,1),-1,days);
   if(endpoint(edge.depends_on,e.source)>limit)move(edge.depends_on,e.source,limit);
  }
 }
 return [...dates].filter(([id,due])=>id!==rootId&&(due!==eligible.get(id)?.due||(starts.get(id)||null)!==(details[id]?.start||null))).map(([id,due])=>{
  const task=eligible.get(id)!,delta=dayDistance(due,task.due!);
  return {id,due,start:starts.get(id)||null,delta};
 });
}
