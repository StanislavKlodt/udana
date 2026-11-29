'use client';
import {useLayoutEffect,useRef,useState,type CSSProperties,type DragEvent} from 'react';
import {Plus,X} from 'lucide-react';
import type {Task,WorkData} from '@/lib/work-types';
import type {ViewSettings} from '@/lib/view-settings';
import {calendarDays} from '@/lib/workspace-views';
import {dateOffset} from '@/lib/view-settings';
import {calendarMonthWindow,calendarWindowWeeks,calendarMonthVisibility,calendarWeekLayout} from '@/lib/calendar-layout';
import {CalendarTask} from './calendar-task';
const weekdays=['Пн.','Вт.','Ср.','Чт.','Пт.','Сб.','Вс.'];
type Draft={day:string;title:string}|null;
type Props={anchor:string;today:string;tasks:Task[];data:WorkData;settings:ViewSettings;busy:string[];open:(id:string)=>void;change:(t:Task,p:Record<string,unknown>)=>void;reschedule:(t:Task)=>void;pointerDrop:(t:Task,day:string|undefined,x:number,y:number)=>void;dragOver:(e:DragEvent)=>void;drop:(e:DragEvent,day?:string)=>void;draft:Draft;setDraft:(d:Draft)=>void;beginDraft:(day:string)=>void;creating:boolean;submitDraft:()=>Promise<void>;showWeekends:()=>void;visibleMonth:(day:string)=>void};
export function CalendarGrid(p:Props){
 const {settings:s}=p,month=s.calendarMode==='month';
 const scroll=useRef<HTMLDivElement>(null),bookmark=useRef<{day:string;offset:number}|null>(null),initialized=useRef(false),changing=useRef(false);
 const [window,setWindow]=useState(()=>calendarMonthWindow(p.anchor)),[expanded,setExpanded]=useState<Set<string>>(()=>new Set());
 const weeks=month?calendarWindowWeeks(window.start,window.count):[calendarDays(p.anchor,'week',true)];
 const columns=s.showWeekends?'repeat(7,minmax(90px,1fr))':'repeat(5,minmax(90px,1fr)) 40px 40px';
 const remember=()=>{const element=scroll.current;if(!element)return;const top=element.scrollTop+element.querySelector<HTMLElement>('.work-calendar-weekdays')!.offsetHeight;for(const row of element.querySelectorAll<HTMLElement>('[data-calendar-week]'))if(row.offsetTop+row.offsetHeight>top){bookmark.current={day:row.dataset.calendarWeek!,offset:row.offsetTop-element.scrollTop};break;}};
 useLayoutEffect(()=>{
  const element=scroll.current;if(!element||!month)return;
  if(bookmark.current){const saved=bookmark.current,row=element.querySelector<HTMLElement>(`[data-calendar-week="${saved.day}"]`);if(row)element.scrollTop=row.offsetTop-saved.offset;bookmark.current=null;}
  else if(!initialized.current){const day=calendarMonthWindow(p.anchor,0,1).start,row=element.querySelector<HTMLElement>(`[data-calendar-week="${day}"]`);if(row)element.scrollTop=row.offsetTop-element.querySelector<HTMLElement>('.work-calendar-weekdays')!.offsetHeight;initialized.current=true;}
  changing.current=false;
 },[window.start,window.count,expanded,month,p.anchor]);
 const onScroll=()=>{
  const element=scroll.current;if(!month||!element||changing.current)return;
  const top=element.scrollTop+element.querySelector<HTMLElement>('.work-calendar-weekdays')!.offsetHeight;
  for(const row of element.querySelectorAll<HTMLElement>('[data-calendar-week]'))if(row.offsetTop+row.offsetHeight>top){p.visibleMonth(dateOffset(row.dataset.calendarWeek!,3));break;}
  if(element.scrollTop<400){remember();changing.current=true;setWindow(w=>({start:dateOffset(w.start,-84),count:Math.min(84,w.count+12)}));}
  else if(element.scrollHeight-element.scrollTop-element.clientHeight<400){remember();changing.current=true;setWindow(w=>({start:dateOffset(w.start,Math.max(0,w.count+12-84)*7),count:Math.min(84,w.count+12)}));}
 };
 const toggle=(day:string)=>{remember();setExpanded(old=>{const next=new Set(old);if(next.has(day))next.delete(day);else next.add(day);return next;});};
 return <div className={'work-calendar-scroll '+(month?'calendar-month-scroll':'')} role="region" aria-label="Календарь задач" tabIndex={0} ref={scroll} onScroll={onScroll}>
  <div className="work-calendar-weekdays" style={{gridTemplateColumns:columns}}>{weekdays.map((name,i)=><div key={name}><span>{month&&!s.showWeekends&&i>4?'':name}</span>{!month&&<strong className={weeks[0][i]===p.today?'calendar-today':''}>{Number(weeks[0][i].slice(8))}</strong>}</div>)}</div>
  {weeks.map(week=>{
   const full=calendarWeekLayout(p.tasks,p.data,week,month||s.showMultiDayTasks),layout=month?calendarMonthVisibility(full,week,expanded,s.showWeekends):{...full,hidden:week.map(()=>0)};
   const stride=month?40:35,height=month?Math.max(220,(layout.lanes+1)*40+40):Math.max(420,(layout.lanes+2)*35);
   return <div key={week[0]} data-calendar-week={week[0]} className={'work-calendar-week '+(month?'month-mode':'week-mode')} onDragOver={p.dragOver} onDrop={e=>{for(const cell of e.currentTarget.querySelectorAll<HTMLElement>('[data-calendar-day]')){const r=cell.getBoundingClientRect();if(e.clientX>=r.left&&e.clientX<r.right){p.drop(e,cell.dataset.calendarDay);break;}}}} style={{'--calendar-columns':columns,minHeight:height} as CSSProperties}>
    <div className="work-calendar-cells">{week.map((day,i)=>{
     const compressed=i>4&&!s.showWeekends,hidden=layout.hidden[i],offset=layout.dayLanes[i]*stride+8;
     return <div key={day} data-calendar-day={day} className={'work-calendar-day '+(day===p.today?'is-today ':'')+(compressed?'compressed':'')} onDragOver={p.dragOver} onDrop={e=>p.drop(e,day)}>
      {month&&<span className={'calendar-day-number '+(day===p.today?'calendar-today':'')}>{Number(day.slice(8))}{day.endsWith('-01')&&<small> {new Date(day+'T12:00:00').toLocaleDateString('ru',{month:'long'})}</small>}</span>}
      {compressed&&month?hidden>0&&<button className="calendar-hidden-weekend" aria-label={'Посмотреть скрытые задачи на '+day} title="Посмотреть скрытые задачи" onClick={p.showWeekends}>●</button>:<>
       {hidden>0?<button className="calendar-more" style={{marginTop:offset}} aria-label={`Ещё ${hidden} задач на ${day}`} onClick={()=>toggle(day)}>Ещё {hidden}</button>:expanded.has(day)?<button className="calendar-more" style={{marginTop:offset}} aria-label={'Показать меньше задач на '+day} onClick={()=>toggle(day)}>Показать меньше</button>:null}
       {p.draft?.day===day?<form className="calendar-draft" style={{marginTop:hidden||expanded.has(day)?4:offset}} onSubmit={e=>{e.preventDefault();void p.submitDraft();}}><input autoFocus disabled={p.creating} aria-label="Название новой задачи в календаре" placeholder="Напишите название задачи" value={p.draft.title} onChange={e=>p.setDraft({day,title:e.target.value})} onKeyDown={e=>{if(e.key==='Escape'&&!p.creating)p.setDraft(null);}}/><button type="submit" disabled={p.creating||!p.draft.title.trim()} aria-label="Сохранить задачу в календаре">✓</button><button type="button" disabled={p.creating} aria-label="Отменить создание задачи в календаре" onClick={()=>p.setDraft(null)}><X size={12}/></button></form>:<button className="calendar-day-add" style={{marginTop:hidden||expanded.has(day)?4:offset}} aria-label={'Добавить задачу на '+day} onClick={()=>p.beginDraft(day)}><Plus size={14}/><span>Добавить задачу</span></button>}
      </>}
     </div>;
    })}</div>
    <div className="work-calendar-events">{layout.segments.map(seg=><div key={seg.task.id+':'+seg.column} className="calendar-event-slot" style={{gridColumn:`${seg.column+1} / span ${seg.span}`,gridRow:seg.lane+1}}><CalendarTask task={seg.task} data={p.data} settings={s} open={p.open} change={p.change} reschedule={p.reschedule} pointerDrop={p.pointerDrop} busy={p.busy.includes(seg.task.id)} from={seg.from} before={seg.continuesBefore} after={seg.continuesAfter}/></div>)}</div>
   </div>;
  })}
 </div>;
}
