'use client';
import {useRef,useState,type DragEvent} from 'react';
import {ChevronLeft,ChevronRight,X} from 'lucide-react';
import {Dialog,DialogContent,DialogHeader,DialogTitle} from '@/components/ui/dialog';
import type {Task,WorkData,Command} from '@/lib/work-types';
import type {ViewSettings} from '@/lib/view-settings';
import {scheduleMove,emptySchedule} from '@/lib/task-schedule';
import {dateOffset} from '@/lib/view-settings';
import {availableFields} from '@/lib/custom-field-values';
import {calendarMiniDays,calendarDragType,moveCalendarTask,readCalendarDrag,validCalendarDay} from '@/lib/calendar-layout';
import {localDay,Pick} from './ui';
import {ViewToolbar} from './view-toolbar';
import {CalendarTask} from './calendar-task';
import {CalendarGrid} from './calendar-grid';
import './calendar.css';
import {ScheduleCancelled} from '@/lib/work-command-error';
export type CalendarControls={saveState:string;retry:()=>void;searchView:()=>void;createSection?:(name:string)=>Promise<unknown>};
type Props={tasks:Task[];data:WorkData;settings:ViewSettings;update:(p:Partial<ViewSettings>)=>void;open:(id:string)=>void;change:(t:Task,p:Record<string,unknown>)=>void;command:Command;create:(p?:Record<string,unknown>)=>Promise<string|undefined>;controls?:CalendarControls;projectId?:string};
const weekdayNames=['Пн.','Вт.','Ср.','Чт.','Пт.','Сб.','Вс.'];
const monthLabel=(day:string)=>new Date(day+'T12:00:00').toLocaleDateString('ru',{month:'long',year:'numeric'});
const monthStep=(day:string,n:number)=>{const d=new Date(day.slice(0,8)+'01T12:00:00');d.setMonth(d.getMonth()+n);return localDay(d);};
export function CalendarView({tasks,data,settings:s,update,open,change,command,create,controls,projectId}:Props){
 const [anchor,setAnchor]=useState(localDay()),[visibleMonth,setVisibleMonth]=useState(localDay()),[miniMonth,setMiniMonth]=useState(localDay()),[error,setError]=useState('');
 const [moving,setMoving]=useState<Task|null>(null),[target,setTarget]=useState(''),[busy,setBusy]=useState<string[]>([]);
 const pending=useRef(new Set<string>()),creating=useRef(false);
 const [draft,setDraft]=useState<{day:string;title:string}|null>(null),[creatingNow,setCreatingNow]=useState(false);
 const today=localDay(),unscheduled=tasks.filter(t=>!t.due);
 const [seek,setSeek]=useState(0);
 const jump=(day:string)=>{setAnchor(day);setVisibleMonth(day);setMiniMonth(day);setSeek(n=>n+1);};
 const step=(n:number)=>jump(s.calendarMode==='week'?dateOffset(anchor,n*7):monthStep(visibleMonth,n));
 const write=async(t:Task,patch:Record<string,unknown>)=>{
  if(pending.current.has(t.id))return false;
  pending.current.add(t.id);setBusy([...pending.current]);setError('');
  try{await command('task.update',{id:t.id,version:t.version,...patch});return true;}catch(e){if(!(e instanceof ScheduleCancelled))setError(e instanceof Error?e.message:'Не удалось перенести задачу. Повтори попытку.');return false;}
  finally{pending.current.delete(t.id);setBusy([...pending.current]);}
 };
 const move=async(t:Task,day:string,grabbedDay?:string)=>{
  if(!validCalendarDay(day))return false;
  return write(t,scheduleMove(t,data,moveCalendarTask(t,data,day,grabbedDay)));
 };
 const drop=(e:DragEvent,day?:string)=>{
  e.preventDefault();e.stopPropagation();const value=readCalendarDrag(e.dataTransfer.getData(calendarDragType));if(!value)return;
  const t=tasks.find(t=>t.id===value.id);if(!t)return;
  if(day)void move(t,day,value.grabbedDay);else void write(t,{due:null,...emptySchedule,repeat:'none',repeatRule:null});
 };
 const dragOver=(e:DragEvent)=>{if(e.dataTransfer.types.includes(calendarDragType)){e.preventDefault();e.dataTransfer.dropEffect='move';}};
 const pointerDrop=(t:Task,grabbedDay:string|undefined,x:number,y:number)=>{
  const element=document.elementFromPoint(x,y);
  if(element?.closest('.work-calendar-unscheduled')){void write(t,{due:null,...emptySchedule,repeat:'none',repeatRule:null});return;}
  const week=element?.closest('.work-calendar-week');if(!week)return;
  for(const cell of week.querySelectorAll<HTMLElement>('[data-calendar-day]')){const rect=cell.getBoundingClientRect();if(x>=rect.left&&x<rect.right){void move(t,cell.dataset.calendarDay!,grabbedDay);break;}}
 };
 const startMoving=(t:Task)=>{setMoving(t);setTarget(t.due||today);setError('');};
 const submitDraft=async()=>{
  if(!draft?.title.trim()||creating.current)return;
  creating.current=true;setCreatingNow(true);setError('');
  try{const id=await create({title:draft.title.trim(),due:draft.day,_keepView:true});if(id)setDraft(null);else setError('Не удалось создать задачу. Название сохранено.');}
  catch{setError('Не удалось создать задачу. Название сохранено.');}
  finally{creating.current=false;setCreatingNow(false);}
 };
 const calendarControls=<div className="calendar-navigation"><button aria-label="Предыдущий период" onClick={()=>step(-1)}><ChevronLeft size={16}/></button><button onClick={()=>jump(today)}>Сегодня</button><button aria-label="Следующий период" onClick={()=>step(1)}><ChevronRight size={16}/></button><span className="calendar-month-label">{monthLabel(s.calendarMode==='month'?visibleMonth:anchor)}</span><button className="calendar-unscheduled-toggle" aria-expanded={s.calendarUnscheduled} onClick={()=>update({calendarUnscheduled:!s.calendarUnscheduled})}>Не запланировано <small>{unscheduled.length}</small></button><Pick label="Масштаб календаря" value={s.calendarMode} onChange={v=>update({calendarMode:v as ViewSettings['calendarMode']})} items={[["week","Недели"],["month","Месяцы"]]}/></div>;
 return <section className="work-calendar">
  {controls?<ViewToolbar create={p=>void create({...p,_keepView:true}).then(id=>{if(id)open(id);})} createSection={controls?.createSection} settings={s} update={update} members={data.members} projects={data.projects} fields={availableFields(data,projectId)} tags={[...new Set(data.tasks.flatMap(t=>t.tags.split(',').map(v=>v.trim()).filter(Boolean)))]} saveState={controls?.saveState||'saved'} retry={controls?.retry||(()=>{})} searchView={controls?.searchView||(()=>{})} calendarControls={calendarControls}/>:<div className="calendar-toolbar">{calendarControls}</div>}
  {error&&<p className="calendar-error" role="alert">{error}</p>}
  <div className="work-calendar-body"><CalendarGrid key={s.calendarMode+':'+anchor+':'+seek} anchor={anchor} today={today} tasks={tasks} data={data} settings={s} busy={busy} open={open} change={change} reschedule={startMoving} pointerDrop={pointerDrop} dragOver={dragOver} drop={drop} draft={draft} setDraft={setDraft} beginDraft={day=>{if(!draft||!draft.title.trim())setDraft({day,title:''});else setError('Сначала сохрани или отмени введённое название.');}} creating={creatingNow} submitDraft={submitDraft} showWeekends={()=>update({showWeekends:true})} visibleMonth={setVisibleMonth}/>{s.calendarUnscheduled&&<aside className="work-calendar-unscheduled" onDragOver={dragOver} onDrop={e=>drop(e)}><header><h3>Не запланировано</h3><button aria-label="Закрыть незапланированные задачи" onClick={()=>update({calendarUnscheduled:false})}><X size={17}/></button></header><div className="calendar-mini-navigation"><button aria-label="Предыдущий месяц мини-календаря" onClick={()=>setMiniMonth(monthStep(miniMonth,-1))}><ChevronLeft size={16}/></button><strong>{monthLabel(miniMonth)}</strong><button aria-label="Следующий месяц мини-календаря" onClick={()=>setMiniMonth(monthStep(miniMonth,1))}><ChevronRight size={16}/></button></div><div className="calendar-mini-grid">{[weekdayNames[6],...weekdayNames.slice(0,6)].map(d=><span key={d}>{d}</span>)}{calendarMiniDays(miniMonth).map(day=><button key={day} aria-label={'Перейти к '+day} aria-current={day===today?'date':undefined} aria-pressed={day===anchor} className={(day===today?'calendar-today ':'')+(day.slice(0,7)!==miniMonth.slice(0,7)?'other-month':'')} onClick={()=>jump(day)}>{Number(day.slice(8))}</button>)}</div><div className="calendar-unscheduled-list"><h4>Задачи без срока</h4>{unscheduled.map(t=><CalendarTask key={t.id} task={t} data={data} settings={s} open={open} change={change} reschedule={startMoving} pointerDrop={pointerDrop} busy={busy.includes(t.id)}/>)}{!unscheduled.length&&<p className="muted">У всех задач указан срок.</p>}<p className="calendar-drop-hint">Перенеси задачу на день календаря. Чтобы убрать срок, перенеси её сюда.</p></div></aside>}</div>
  <Dialog open={!!moving} onOpenChange={v=>{if(!v&&!busy.length)setMoving(null);}}><DialogContent className="calendar-move-dialog"><DialogHeader><DialogTitle>Перенести задачу</DialogTitle></DialogHeader><p>{moving?.title}</p><form onSubmit={e=>{e.preventDefault();const day=new FormData(e.currentTarget).get("calendar-day");if(moving&&validCalendarDay(day))void move(moving,day).then(ok=>{if(ok)setMoving(null);});}}><label>Новый срок выполнения<input name="calendar-day" required aria-label="Новый срок задачи" type="date" value={target} onChange={e=>setTarget(e.target.value)}/></label>{moving&&data.taskDetails?.[moving.id]?.start&&<p className="muted">Дата начала сдвинется вместе со сроком: длительность сохранится.</p>}<button type="submit" className="primary" disabled={!moving||busy.includes(moving.id)}>Перенести</button></form>{error&&<p role="alert">{error}</p>}</DialogContent></Dialog>
 </section>;
}
