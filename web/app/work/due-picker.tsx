'use client';
import {useRef,useState} from 'react';
import {CalendarDays,Clock,Repeat2} from 'lucide-react';
import {Calendar} from '@/components/ui/calendar';
import {ru} from 'react-day-picker/locale';
import {Popover,PopoverContent,PopoverTrigger} from '@/components/ui/popover';
import type {TaskDetails} from '@/lib/work-types';
import {configureSchedule,deviceTimeZone,emptySchedule} from '@/lib/task-schedule';
import {resolveRepeatRule,repeatRuleSchema,type RepeatRule,type RepeatKind} from '@/lib/recurrence';
import {RepeatSettings} from './repeat-settings';
import {dueLabel,localDay} from './ui';
import {ScheduleCancelled} from '@/lib/work-command-error';

function pickerRule(kind:RepeatKind,date:string,raw?:RepeatRule|null){const r=resolveRepeatRule(kind==='none'?'daily':kind,date,raw)!;return raw?r:{...r,timeZone:deviceTimeZone()};}
type Props={value:string|null;details?:TaskDetails;onChange:(patch:Record<string,unknown>)=>void|Promise<unknown>;label?:string;compact?:boolean;disabled?:boolean};
export function DuePicker({value,details,onChange,label='Срок выполнения',compact=false,disabled=false}:Props){
 const form=useRef<HTMLFormElement>(null);
 const [open,setOpen]=useState(false),[saving,setSaving]=useState(false),[problem,setProblem]=useState('');
 const [due,setDue]=useState(value||''),[start,setStart]=useState(details?.start||''),[time,setTime]=useState(details?.dueTime||''),[startTime,setStartTime]=useState(details?.startTime||'');
 const [repeat,setRepeat]=useState(details?.repeat||'none'),[rule,setRule]=useState<RepeatRule>(()=>pickerRule(details?.repeat||'none',value||localDay(),details?.repeatRule));
 const [showStart,setShowStart]=useState(false),[showTime,setShowTime]=useState(false),[showRepeat,setShowRepeat]=useState(false),[selectStart,setSelectStart]=useState(false);
 const zone=deviceTimeZone();
 async function apply(day?:string){
  if(saving)return;
  const values=form.current?new FormData(form.current):null;
  const d=day??String(values?.get('due')??due),s=showStart?String(values?.get('start')??start):'';
  setDue(d);setStart(s);
  const endClock=showTime?String(values?.get('due-time')??time):'',beginClock=showTime&&s?String(values?.get('start-time')??startTime):'';
  const meta={start:s||null,dueTime:endClock||null,startTime:beginClock||null,timeZone:zone,dueAt:details?.dueAt,startAt:details?.startAt};
  try{configureSchedule(meta,d||null,{due:d});}catch(e){setProblem(e instanceof Error?e.message:'Проверьте даты.');return;}
  if(repeat!=='none'&&!d){setProblem('Укажите срок выполнения для повторения.');return;}
  const checked=repeatRuleSchema.safeParse({...rule,...(d!==value?{anchor:d,...(rule.monthDay===Number((value||localDay()).slice(8))?{monthDay:Number(d.slice(8))}:{}),...(repeat==='weekly'&&rule.weekdays.length===1&&rule.weekdays[0]===new Date((value||localDay())+'T12:00:00').getDay()?{weekdays:[new Date(d+'T12:00:00').getDay()]}:{})}:{})});
  if(repeat!=='none'&&(!checked.success||rule.frequency==='week'&&!rule.weekdays.length||rule.until&&rule.until<d)){setProblem('Проверьте интервал, дни недели и окончание повторения.');return;}
  setSaving(true);setProblem('');
  try{await onChange({due:d||null,start:s||null,dueTime:endClock||null,startTime:beginClock||null,timeZone:zone,repeat,repeatRule:repeat==='none'?null:checked.success?checked.data:null});setOpen(false);}
  catch(e){if(!(e instanceof ScheduleCancelled))setProblem(e instanceof Error?e.message:'Не удалось сохранить дату. Повторите попытку.');}
  finally{setSaving(false);}
 }
 function opened(v:boolean){if(saving)return;setOpen(v);if(!v)return;setDue(value||'');setStart(details?.start||'');setTime(details?.dueTime||'');setStartTime(details?.startTime||'');setRepeat(details?.repeat||'none');setRule(pickerRule(details?.repeat||'none',value||localDay(),details?.repeatRule));setShowStart(!!details?.start);setShowTime(!!details?.dueTime||!!details?.startTime);setShowRepeat(!!details?.repeat&&details.repeat!=='none');setSelectStart(false);setProblem('');}
 return <Popover open={open} onOpenChange={opened}><PopoverTrigger asChild><button type="button" className="task-date-picker" disabled={disabled} aria-label={label+': '+(value||'Нет срока выполнения')} title={details?.dueAt||details?.startAt?'Часовой пояс: '+zone:undefined}>{(!compact||!value)&&<CalendarDays className={!value?'empty-field-icon':''} size={24}/>}<span>{value?(details?.start?dueLabel(details.start)+(details.startTime?' · '+details.startTime:'')+' — ':'')+dueLabel(value)+(details?.dueTime?' · '+details.dueTime:''):compact?'':'Нет срока выполнения'}</span>{details?.repeat&&details.repeat!=='none'&&<Repeat2 size={14}/>}</button></PopoverTrigger>
 <PopoverContent className="task-date-menu" align="start"><form ref={form} onSubmit={e=>{e.preventDefault();void apply();}}>
  <div className="date-inputs">{showStart?<label>Начало<input name="start" aria-label="Дата начала" type="date" defaultValue={start} onFocus={()=>setSelectStart(true)} onChange={e=>setStart(e.target.value)}/></label>:<button type="button" onClick={()=>{setShowStart(true);setSelectStart(true);}}>+ Дата начала</button>}<label>Срок выполнения<input name="due" aria-label="Дата окончания" type="date" defaultValue={due} onFocus={()=>setSelectStart(false)} onChange={e=>setDue(e.target.value)}/></label></div>
  <Calendar mode="single" locale={ru} weekStartsOn={1} selected={(selectStart?start:due)?new Date((selectStart?start:due)+'T12:00:00'):undefined} defaultMonth={due?new Date(due+'T12:00:00'):new Date()} onSelect={d=>{if(!d)return;const day=localDay(d);const input=form.current?.elements.namedItem(selectStart?'start':'due');if(input instanceof HTMLInputElement)input.value=day;if(selectStart){setStart(day);setSelectStart(false);}else{setDue(day);if(!showStart&&!showTime&&!showRepeat)void apply(day);}}}/>
  {showTime&&<div className="date-times">{showStart&&<label className="date-option">Время начала<input name="start-time" aria-label="Время начала" type="time" defaultValue={startTime} onChange={e=>setStartTime(e.target.value)}/></label>}<label className="date-option">Время окончания<input name="due-time" aria-label="Время выполнения" type="time" defaultValue={time} onChange={e=>setTime(e.target.value)}/></label><small className="muted">Местное время · {zone}</small></div>}
  {showRepeat&&<RepeatSettings kind={repeat} rule={rule} onChange={setRule} onKind={setRepeat}/>}{problem&&<p role="alert">{problem}</p>}
  <footer><button type="button" title={showTime?'Убрать время':'Добавить время'} aria-label={showTime?'Убрать время':'Добавить время'} aria-pressed={showTime} onClick={()=>{setShowTime(v=>!v);setTime('');setStartTime('');}}><Clock size={17}/></button><button type="button" title="Поставить на повтор" aria-label="Поставить на повтор" onClick={()=>setShowRepeat(v=>!v)}><Repeat2 size={17}/></button><button type="button" disabled={saving} onClick={()=>{setSaving(true);Promise.resolve(onChange({due:null,...emptySchedule,repeat:'none',repeatRule:null})).then(()=>setOpen(false)).catch(e=>setProblem(e instanceof Error?e.message:'Не удалось очистить срок.')).finally(()=>setSaving(false));}}>Очистить</button><button type="submit" className="primary" disabled={saving}>{saving?'Сохранение…':'Готово'}</button></footer>
 </form></PopoverContent></Popover>;
}
