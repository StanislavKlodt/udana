'use client';
import {useEffect,useRef,useState,type PointerEvent,type RefObject} from 'react';
import type {Task,WorkData} from '@/lib/work-types';
import {dateOffset} from '@/lib/view-settings';
import {timelineDateChange,timelineNameWidth} from '@/lib/timeline-layout';
export type TimelineGesture={task:Task;kind:'move'|'start'|'end'|'connect';grabbedDay:string;day:string;target:string|null;x:number;y:number;moved:boolean};
type Options={scroller:RefObject<HTMLDivElement|null>;data:WorkData;commit:(gesture:TimelineGesture)=>void;extend:(direction:number)=>void};
export function timelineDayAt(element:HTMLDivElement,x:number){return dateOffset(element.dataset.timelineStart!,Math.floor((x-element.getBoundingClientRect().left-timelineNameWidth+element.scrollLeft)/Number(element.dataset.dayWidth)));}
export function useTimelineGesture({scroller,data,commit,extend}:Options){
 const [gesture,setGesture]=useState<TimelineGesture|null>(null),cleanup=useRef<(()=>void)|null>(null),suppressClick=useRef(false);
 useEffect(()=>()=>cleanup.current?.(),[]);
 const begin=(event:PointerEvent,task:Task,kind:TimelineGesture['kind'])=>{
  if(event.button!==0||!scroller.current)return;
  cleanup.current?.();event.preventDefault();event.stopPropagation();
  const element=scroller.current,originX=event.clientX,originY=event.clientY;
  let value:TimelineGesture={task,kind,grabbedDay:timelineDayAt(element,event.clientX),day:timelineDayAt(element,event.clientX),target:null,x:event.clientX,y:event.clientY,moved:false};
  let frame=0,stopped=false,lastExtend=0;setGesture(value);
  const read=()=>{const target=document.elementFromPoint(value.x,value.y)?.closest<HTMLElement>('[data-timeline-task]')?.dataset.timelineTask||null;value={...value,day:timelineDayAt(element,value.x),target:target===task.id?null:target};setGesture(value);};
  const move=(e:globalThis.PointerEvent)=>{if(e.pointerId!==event.pointerId)return;e.preventDefault();value={...value,x:e.clientX,y:e.clientY,moved:value.moved||Math.abs(e.clientX-originX)+Math.abs(e.clientY-originY)>4};read();};
  const finish=()=>{stopped=true;cancelAnimationFrame(frame);window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',cancel);window.removeEventListener('keydown',key);cleanup.current=null;setGesture(null);};
  const cancel=()=>{suppressClick.current=value.moved;finish();};
  const up=(e:globalThis.PointerEvent)=>{if(e.pointerId!==event.pointerId)return;const rect=element.getBoundingClientRect();const inside=e.clientX>=rect.left+timelineNameWidth&&e.clientX<=rect.right&&e.clientY>=rect.top&&e.clientY<=rect.bottom;suppressClick.current=value.moved;finish();if(value.moved&&inside)commit(value);};
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();cancel();}};
  const tick=(now:number)=>{if(stopped)return;const rect=element.getBoundingClientRect(),inside=value.x>=rect.left+timelineNameWidth&&value.x<=rect.right&&value.y>=rect.top&&value.y<=rect.bottom;if(value.moved&&inside){const horizontal=value.x>rect.right-44?14:value.x<rect.left+timelineNameWidth+32?-14:0;if(horizontal){const previous=element.scrollLeft;element.scrollLeft+=horizontal;if(element.scrollLeft===previous&&now-lastExtend>300){extend(Math.sign(horizontal));lastExtend=now;}read();}const vertical=value.y>rect.bottom-35?10:value.y<rect.top+56?-10:0;if(vertical)element.scrollTop+=vertical;}frame=requestAnimationFrame(tick);};
  cleanup.current=finish;window.addEventListener('pointermove',move,{passive:false});window.addEventListener('pointerup',up);window.addEventListener('pointercancel',cancel);window.addEventListener('keydown',key);frame=requestAnimationFrame(tick);
 };
 const click=(task:Task,open:(id:string)=>void)=>{if(suppressClick.current){suppressClick.current=false;return;}open(task.id);};
 const preview=gesture&&gesture.kind!=='connect'&&gesture.moved?timelineDateChange(gesture.task,data,gesture.kind,gesture.grabbedDay,gesture.day):null;
 return {gesture,preview,begin,click};
}
