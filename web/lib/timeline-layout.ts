import type {Task,WorkData,Project} from './work-types';
import {dateOffset} from './view-settings';
import {dayDistance,type DependencyEdge} from './dependency-schedule';
export {dayDistance} from './dependency-schedule';
import {calendarRange} from './calendar-layout';
import {dependencyEndpoints} from './dependency-types';
export const timelineRowHeight=40,timelineSectionHeight=36,timelineHeaderHeight=56,timelineNameWidth=260;
export type TimelineBar={task:Task;from:string;to:string;x:number;width:number;y:number;lane:number;before:boolean;after:boolean;milestone:boolean};
export type TimelineGroup={id:string;name:string;y:number;height:number;collapsed:boolean;rows:Task[];bars:TimelineBar[]};
export function timelineGeometry(from:string,to:string,start:string,count:number,dayWidth:number,milestone=false){
 const end=dateOffset(start,count-1);if(to<start||from>end)return null;
 const first=from<start?start:from,last=to>end?end:to;
 return {x:dayDistance(first,start)*dayWidth+3,width:Math.max(8,(dayDistance(last,first)+1)*dayWidth-6),before:from<start,after:to>end,milestone};
}
export function timelineLayout(tasks:Task[],data:WorkData,project:Project|undefined,start:string,count:number,dayWidth:number,gantt:boolean,collapsed:string[]=[]){
 const sections=project?data.sections.filter(s=>s.project_id===project.id):[{id:'all',name:'Задачи'}];
 const sectionOf=new Map(data.links.filter(l=>l.project_id===project?.id).map(l=>[l.task_id,l.section_id]));
 const known=new Set(sections.map(s=>s.id));if(project&&tasks.some(t=>(gantt||t.due)&&!known.has(sectionOf.get(t.id)||'')))sections.push({id:'unsectioned',name:'Без раздела',project_id:project.id,position:99999});
 let y=timelineHeaderHeight;const groups:TimelineGroup[]=[];
 for(const section of sections){
  const bars:TimelineBar[]=[],ends:string[]=[];const folded=collapsed.includes(section.id);
  const selected=tasks.filter(t=>(gantt||t.due)&&(!project||(sectionOf.get(t.id)||'unsectioned')===section.id));
  const candidates=gantt?selected:selected.toSorted((a,b)=>(calendarRange(a,data)!.from.localeCompare(calendarRange(b,data)!.from)));
  for(const [index,task] of candidates.entries()){
   if(!task.due)continue;
   const milestone=data.taskDetails?.[task.id]?.kind==='milestone',range=milestone?{from:task.due!,to:task.due!}:calendarRange(task,data)!;
   const geometry=timelineGeometry(range.from,range.to,start,count,dayWidth,milestone);if(!geometry)continue;
   let lane=gantt?index:ends.findIndex(end=>end<range.from);if(lane<0)lane=ends.length;ends[lane]=range.to;
   bars.push({task,from:range.from,to:range.to,...geometry,lane,y:y+timelineSectionHeight+lane*timelineRowHeight+6});
  }
  const height=timelineSectionHeight+(folded?0:Math.max(1,gantt?selected.length:ends.length)*timelineRowHeight);
  groups.push({id:section.id,name:section.name,y,height,collapsed:folded,rows:folded?[]:selected,bars:folded?[]:bars});y+=height;
 }
 return {groups,bars:groups.flatMap(g=>g.bars),height:y};
}
export function timelineDateChange(task:Task,data:WorkData,kind:'move'|'start'|'end',grabbedDay:string,targetDay:string){
 if(!task.due)return {due:targetDay,start:null};
 const start=data.taskDetails?.[task.id]?.start,from=start||task.due;
 if(kind==='start')return {due:task.due,start:targetDay>task.due?task.due:targetDay};
 if(kind==='end')return {due:targetDay<from?from:targetDay,start:start||null};
 const delta=dayDistance(targetDay,grabbedDay);
 return {due:dateOffset(task.due,delta),start:start?dateOffset(start,delta):null};
}
export function timelineDependencyPath(from:TimelineBar,to:TimelineBar,type:DependencyEdge['type']='FS'){
 const e=dependencyEndpoints(type),x1=e.source==='start'?from.x:from.x+from.width,y1=from.y+13,x2=e.target==='start'?to.x:to.x+to.width,y2=to.y+13;
 if(type!=='FS'){const bend1=x1+(e.source==='start'?-14:14),bend2=x2+(e.target==='start'?-14:14),between=y1<y2?y2-21:y2+21;return `M ${x1} ${y1} H ${bend1} V ${between} H ${bend2} V ${y2} H ${x2}`;}
 if(x2>x1+14){const mid=(x1+x2)/2;return `M ${x1} ${y1} H ${mid} V ${y2} H ${x2}`;}
 const bend=x1+14,back=x2-12,between=y1<y2?y2-21:y2+21;
 return `M ${x1} ${y1} H ${bend} V ${between} H ${back} V ${y2} H ${x2}`;
}
export function timelineEdges(bars:TimelineBar[],edges:DependencyEdge[]){
 const byId=new Map(bars.map(bar=>[bar.task.id,bar]));
 return edges.flatMap(edge=>{const from=byId.get(edge.depends_on),to=byId.get(edge.task_id);if(!from||!to)return [];const e=dependencyEndpoints(edge.type),a=e.source==='start'?from.from:from.to,b=e.target==='start'?to.from:to.to;return [{...edge,from,to,path:timelineDependencyPath(from,to,edge.type),conflict:!from.task.completed&&!to.task.completed&&(e.gap?a>=b:a>b)}];});
}
export function timelineHeader(start:string,count:number,zoom:string){
 const days=Array.from({length:count},(_,i)=>dateOffset(start,i));
 const months:{day:string;label:string;index:number;span:number}[]=[],units:{day:string;label:string;index:number;span:number}[]=[];
 for(const [i,day] of days.entries()){
  const month=day.slice(0,7);if(!months.length||months.at(-1)!.day.slice(0,7)!==month)months.push({day,label:new Date(day+'T12:00:00Z').toLocaleDateString('ru',{timeZone:'UTC',month:'long',year:'numeric'}),index:i,span:1});else months.at(-1)!.span++;
  if(zoom==='days')units.push({day,label:String(Number(day.slice(8))),index:i,span:1});
  else if(!units.length||new Date(day+'T12:00:00Z').getUTCDay()===1)units.push({day,label:day.slice(8)+'/'+day.slice(5,7),index:i,span:1});else units.at(-1)!.span++;
 }
 return {days,months,units};
}
