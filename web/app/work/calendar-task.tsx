'use client';
import {useRef,type CSSProperties,type DragEvent,type PointerEvent} from 'react';
import {CalendarDays} from 'lucide-react';
import type {Task,WorkData} from '@/lib/work-types';
import {calendarDragType,calendarTaskColor,calendarTaskTime} from '@/lib/calendar-layout';
import type {ViewSettings} from '@/lib/view-settings';
import {Tick} from './ui';
type Props={task:Task;data:WorkData;settings:ViewSettings;open:(id:string)=>void;change:(task:Task,patch:Record<string,unknown>)=>void;reschedule:(task:Task)=>void;pointerDrop:(task:Task,day:string|undefined,x:number,y:number)=>void;busy:boolean;from?:string;before?:boolean;after?:boolean};
export function CalendarTask({task:t,data,settings,open,change,reschedule,pointerDrop,busy,from,before,after}:Props){
 const color=calendarTaskColor(t,data,settings.calendarColor),time=calendarTaskTime(t,data);
 const gesture=useRef<{pointer:number;x:number;y:number;day?:string;moved:boolean}|null>(null),suppressClick=useRef(false);
 const grabbedDay=(element:HTMLElement,x:number)=>{
  const cells=element.closest('.work-calendar-week')?.querySelectorAll<HTMLElement>('[data-calendar-day]');
  for(const cell of cells||[]){const rect=cell.getBoundingClientRect();if(x>=rect.left&&x<rect.right)return cell.dataset.calendarDay;}
  return from;
 };
 const pointerDown=(e:PointerEvent<HTMLElement>)=>{
  if(busy||e.button!==0)return;
  e.preventDefault();e.currentTarget.focus();suppressClick.current=false;
  gesture.current={pointer:e.pointerId,x:e.clientX,y:e.clientY,day:grabbedDay(e.currentTarget,e.clientX),moved:false};
  e.currentTarget.setPointerCapture(e.pointerId);
 };
 const pointerMove=(e:PointerEvent<HTMLElement>)=>{const g=gesture.current;if(g&&g.pointer===e.pointerId&&Math.hypot(e.clientX-g.x,e.clientY-g.y)>5)g.moved=true;};
 const pointerUp=(e:PointerEvent<HTMLElement>)=>{
  const g=gesture.current;gesture.current=null;
  if(g?.pointer!==e.pointerId)return;
  suppressClick.current=g.moved;
  if(g.moved)pointerDrop(t,g.day,e.clientX,e.clientY);
 };
 const drag=(e:DragEvent<HTMLElement>)=>{
  e.stopPropagation();
  const day=grabbedDay(e.currentTarget,e.clientX);
  e.dataTransfer.effectAllowed='move';e.dataTransfer.setData(calendarDragType,JSON.stringify({id:t.id,...(day?{grabbedDay:day}:{})}));
 };
 return <article data-task-id={t.id} aria-busy={busy} className={'work-calendar-task '+(t.completed?'completed ':'')+(color?'colored ':'')+(before?'continues-before ':'')+(after?'continues-after':'')} style={color?{'--calendar-color':color} as CSSProperties:undefined} draggable={!busy} onDragStart={drag}>
  <Tick checked={!!t.completed} onChange={()=>change(t,{completed:1-t.completed})} label={t.completed?'Вернуть в работу '+t.title:'Завершить '+t.title}/>
  <span role="button" tabIndex={0} draggable={false} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={()=>{gesture.current=null;suppressClick.current=true;}} className="calendar-task-title" title={t.title} onClick={()=>{if(suppressClick.current){suppressClick.current=false;return;}open(t.id);}} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open(t.id);}}}>{time&&<small>{time} </small>}{t.title||'Новая задача'}</span>
  <button className="calendar-task-move" aria-label={'Перенести '+t.title} title="Перенести на другую дату" disabled={busy} onClick={()=>reschedule(t)}><CalendarDays size={13}/></button>
 </article>;
}
