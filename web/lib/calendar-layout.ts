import type {Task,WorkData} from './work-types';
import {dateOffset,type ViewSettings} from './view-settings';
import {availableFields,customValue} from './custom-field-values';
export type CalendarSegment={task:Task;from:string;to:string;column:number;span:number;lane:number;continuesBefore:boolean;continuesAfter:boolean};
export function validCalendarDay(day:unknown):day is string{
 if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day))return false;
 const date=new Date(day+'T12:00:00Z');return !Number.isNaN(date.getTime())&&date.toISOString().slice(0,10)===day;
}
export function calendarMiniDays(anchor:string){
 const first=anchor.slice(0,8)+'01',weekday=new Date(first+'T12:00:00Z').getUTCDay();
 return Array.from({length:42},(_,i)=>dateOffset(first,i-weekday));
}
export function calendarRange(task:Task,data:WorkData,multi=true){
 if(!task.due)return null;
 const start=data.taskDetails?.[task.id]?.start;
 return {from:multi&&start&&start<task.due?start:task.due,to:task.due};
}
export function calendarWeekLayout(tasks:Task[],data:WorkData,days:string[],multi=true){
 const segments:CalendarSegment[]=[],occupied:boolean[][]=[];
 if(!days.length)return {segments,lanes:0,dayLanes:[] as number[]};
 const candidates=tasks.flatMap(task=>{
  const range=calendarRange(task,data,multi);if(!range||range.to<days[0]||range.from>days.at(-1)!)return [];
  const from=range.from<days[0]?days[0]:range.from,to=range.to>days.at(-1)!?days.at(-1)!:range.to;
  const column=days.indexOf(from),span=days.indexOf(to)-column+1;
  return column<0||span<=0?[]:[{task,range,from,to,column,span}];
 }).sort((a,b)=>b.span-a.span);
 for(const {task,range,from,to,column,span} of candidates){
  let lane=0;while(occupied[lane]?.slice(column,column+span).some(Boolean))lane++;
  occupied[lane]??=Array(days.length).fill(false);for(let c=column;c<column+span;c++)occupied[lane][c]=true;
  segments.push({task,from,to,column,span,lane,continuesBefore:range.from<from,continuesAfter:range.to>to});
 }
 const dayLanes=days.map((_,c)=>occupied.reduce((n,row,i)=>row[c]?i+1:n,0));
 return {segments,lanes:occupied.length,dayLanes};
}
export function calendarMonthWindow(anchor:string,before=8,count=26){
 if(!validCalendarDay(anchor))throw Error('Некорректная дата календаря');
 const first=anchor.slice(0,8)+'01',weekday=(new Date(first+'T12:00:00Z').getUTCDay()+6)%7;
 return {start:dateOffset(first,-weekday-before*7),count};
}
export function calendarWindowWeeks(start:string,count:number){
 return Array.from({length:count},(_,w)=>Array.from({length:7},(_,d)=>dateOffset(start,w*7+d)));
}
export function calendarMonthVisibility(layout:ReturnType<typeof calendarWeekLayout>,days:string[],expanded:ReadonlySet<string>,weekends:boolean,limit=4){
 const hidden=days.map(()=>0),segments:CalendarSegment[]=[];
 for(const segment of layout.segments){
  let run=-1;
  for(let c=segment.column;c<=segment.column+segment.span;c++){
   const inside=c<segment.column+segment.span;
   const visible=inside&&(weekends||c<5)&&(segment.lane<limit||expanded.has(days[c]));
   if(inside&&!visible)hidden[c]++;
   if(visible&&run<0)run=c;
   if(!visible&&run>=0){const end=c-1;segments.push({...segment,from:days[run],to:days[end],column:run,span:c-run,continuesBefore:segment.continuesBefore||run>segment.column,continuesAfter:segment.continuesAfter||end<segment.column+segment.span-1});run=-1;}
  }
 }
 const dayLanes=days.map((day,c)=>(!weekends&&c>4)?0:expanded.has(day)?layout.dayLanes[c]:Math.min(limit,layout.dayLanes[c]));
 return {segments,hidden,dayLanes,lanes:Math.max(0,...dayLanes)};
}
export function moveCalendarTask(task:Task,data:WorkData,target:string,grabbedDay?:string){
 if(!validCalendarDay(target)||grabbedDay!==undefined&&!validCalendarDay(grabbedDay))throw Error('Некорректная дата переноса');
 const start=data.taskDetails?.[task.id]?.start;
 if(!task.due)return {due:target,...(start?{start:target}:{})};
 const origin=grabbedDay||task.due,delta=Math.round((Date.parse(target+'T12:00:00Z')-Date.parse(origin+'T12:00:00Z'))/86400000);
 return {due:dateOffset(task.due,delta),...(start?{start:dateOffset(start,delta)}:{})};
}
export function calendarTaskColor(task:Task,data:WorkData,choice:ViewSettings['calendarColor']){
 if(choice==='none')return null;
 if(choice.startsWith('custom:')){
  const field=availableFields(data).find(f=>f.id===choice.slice(7));const value=customValue(data,task,choice.slice(7));
  return calendarColor(field?.options.find(o=>o.id===value)?.color);
 }
 const project=data.projects.find(p=>data.links.some(l=>l.task_id===task.id&&l.project_id===p.id));return calendarColor(project?.color);
}
const colors:Record<string,string>={red:'#ea7478',orange:'#eaaa67',yellow:'#ddcb63',green:'#86b980',teal:'#78bcb9',blue:'#7e9fdf',purple:'#b395d8',pink:'#df91b9',gray:'#9e9fa3',none:'#9e9fa3'};
export function calendarColor(value?:string){if(!value)return null;if(/^#[\da-f]{3}(?:[\da-f]{3})?$/i.test(value))return value;return colors[value.replace(/^(dark|light)[-_]/,'')]||null;}
export function calendarTaskTime(task:Task,data:WorkData){return data.taskDetails?.[task.id]?.dueTime||'';}
export const calendarDragType='application/x-work-calendar-task';
export function readCalendarDrag(raw:string){try{const value=JSON.parse(raw);return typeof value?.id==='string'&&value.id.length>0&&value.id.length<=200&&(value.grabbedDay===undefined||validCalendarDay(value.grabbedDay))?{id:value.id,grabbedDay:value.grabbedDay as string|undefined}:null;}catch{return null;}}
