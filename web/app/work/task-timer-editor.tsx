'use client';
import {useEffect,useRef,useState} from 'react';
import {Timer,Pause,Play} from 'lucide-react';
import {Popover,PopoverTrigger,PopoverContent} from '@/components/ui/popover';
import type {CustomField,WorkData} from '@/lib/work-types';
import {timerCommandSchema,type TimerCommand} from '@/lib/task-timer-command';
import {businessElapsed} from '@/lib/business-time';
import {timerLabel} from '@/lib/task-timer';
import {useTaskTimers,TimerRequestError} from './task-timer-context';
import './task-timer.css';
export function TaskTimerEditor({field,data,task,project}:{field:CustomField;data:WorkData;task:string;project?:string}){
 const {client,snapshot}=useTaskTimers(),record=snapshot.records.find(r=>r.task===task&&r.field===field.id);
 const [open,setOpen]=useState(false),[hours,setHours]=useState('1'),[minutes,setMinutes]=useState('0'),[busy,setBusy]=useState(false),[error,setError]=useState(''),[pending,setPending]=useState<TimerCommand|null>(null),[tick,setTick]=useState(0);const flight=useRef(false);
 const storageKey='work-timer-pending:'+data.me.id+':'+task+':'+field.id;
 useEffect(()=>{
  const handle=setTimeout(()=>{try{const value=sessionStorage.getItem(storageKey);if(value){const parsed=timerCommandSchema.safeParse(JSON.parse(value));if(parsed.success&&parsed.data.task===task&&parsed.data.field===field.id)setPending(parsed.data);}}catch{}},0);
  return()=>clearTimeout(handle);
 },[storageKey,task,field.id]);
 useEffect(()=>{if(record?.view.state!=='running')return;const timer=setInterval(()=>{if(!document.hidden)setTick(Date.now());},1000);return()=>clearInterval(timer);},[record?.view.state]);
 const observedAt=record?.observedAt||snapshot.serverNow,receivedAt=record?.receivedAt??snapshot.receivedAt;
 const now=observedAt?new Date(Date.parse(observedAt)+Math.max(0,tick-receivedAt)).toISOString():null;
 let remaining=record?.view.remaining||0;
 if(record?.view.state==='running'&&observedAt&&now)try{remaining=Math.max(0,remaining-businessElapsed(observedAt,now,record.timer.clock));}catch{}
 const state=record?(record.view.state==='running'&&remaining===0?'expired':record.view.state):'empty';
 const pid=record?.project||project||data.links.find(l=>l.task_id===task&&data.projectFields?.[l.project_id]?.some(f=>f.id===field.id))?.project_id;
 const attached=!!pid&&data.links.some(l=>l.task_id===task&&l.project_id===pid)&&!!data.projectFields?.[pid]?.some(f=>f.id===field.id);
 const clearPending=()=>{sessionStorage.removeItem(storageKey);setPending(null);};
 async function send(input:TimerCommand){
  if(flight.current)return;flight.current=true;setBusy(true);setError('');setPending(input);
  try{sessionStorage.setItem(storageKey,JSON.stringify(input));await client.execute(input);clearPending();}
  catch(e){if(e instanceof TimerRequestError&&e.status>=400&&e.status<500)try{clearPending();}catch{}setError(e instanceof Error?e.message:'Действие не подтверждено. Повторите его.');}
  finally{flight.current=false;setBusy(false);}
 }
 const command=(operation:TimerCommand['operation'])=>{
  if(!pid){setError('Добавьте задачу в проект с этим полем.');return;}
  const h=Number(hours),m=Number(minutes),duration=(h*60+m)*60000;
  const parsed=timerCommandSchema.safeParse({task,field:field.id,project:pid,operation,timeZone:data.scheduleContext?.timeZone||'UTC',version:record?.timer.version||0,requestId:crypto.randomUUID(),...(operation==='start'?{duration}:{})});
  if(operation==='start'&&(!Number.isInteger(h)||h<0||!Number.isInteger(m)||m<0||m>59)||!parsed.success){setError('Укажите длительность от одной минуты до 366 дней.');return;}
  void send(parsed.data);
 };
 return <div className="custom-field-row task-timer-field" data-tick={tick}><label>{field.name}</label><Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild><button type="button" className={'custom-value-trigger timer-value '+state} aria-label={field.name} disabled={busy}><Timer size={15}/>{snapshot.loading?'Загрузка…':record?timerLabel(remaining):'Запустить таймер'}{state==='paused'&&<Pause size={13}/>}</button></PopoverTrigger><PopoverContent className="task-picker-menu task-timer-menu" align="start"><strong>{field.name}</strong>{record&&<><output aria-label="Оставшееся время">{timerLabel(remaining)}</output><p>{state==='expired'?'Таймер истёк':state==='paused'?'Приостановлен':record.view.outsideWorkHours?'Продолжится в рабочее время':'Таймер идёт'}</p><small>График проекта «{data.projects.find(p=>p.id===record.project)?.name||record.project}» · {record.timer.clock.timeZone}</small>{record.timer.deadline&&<small>Окончание: {new Date(record.timer.deadline).toLocaleString('ru-RU',{timeZone:record.timer.clock.timeZone})}</small>}</>}
  {snapshot.error&&<p role="alert">{snapshot.error}<button type="button" onClick={()=>void client.refresh()}>Обновить</button></p>}
  {!pending&&<>{record&&state!=='expired'&&<button type="button" disabled={busy||snapshot.loading||!!snapshot.error||field.readOnly} onClick={()=>command(state==='paused'?'resume':'pause')}>{state==='paused'?<Play size={15}/>:<Pause size={15}/>} {state==='paused'?'Продолжить':'Приостановить'}</button>}<fieldset disabled={busy||snapshot.loading||!!snapshot.error||field.readOnly||!attached&&!record}><legend>{record?'Задать длительность и запустить заново':'Длительность рабочего времени'}</legend><div className="timer-duration-inputs"><label>Часы<input type="number" min="0" max="8784" aria-label="Длительность: часы" value={hours} onChange={e=>setHours(e.target.value)}/></label><label>Минуты<input type="number" min="0" max="59" aria-label="Длительность: минуты" value={minutes} onChange={e=>setMinutes(e.target.value)}/></label></div><button type="button" className="primary" onClick={()=>command('start')}><Play size={15}/> {record?'Запустить заново':'Запустить'}</button></fieldset></>}
  {pending&&<p>Действие ожидает подтверждения.<button type="button" disabled={busy} onClick={()=>void send(pending)}>Повторить действие</button></p>}{error&&<p role="alert">{error}</p>}
 </PopoverContent></Popover></div>;
}
