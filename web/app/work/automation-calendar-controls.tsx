'use client';
import {useState} from 'react';
import {CalendarDays,Clock} from 'lucide-react';
import {Calendar} from '@/components/ui/calendar';
import {Popover,PopoverContent,PopoverTrigger} from '@/components/ui/popover';
import {ru} from 'react-day-picker/locale';
import {dueLabel,localDay} from './ui';

export function AutomationCalendarField({label,value,change}:{label:string;value:string|null|undefined;change:(date:string|null)=>void}){
 const [open,setOpen]=useState(false),[month,setMonth]=useState(()=>value?new Date(value+'T12:00:00'):new Date());
 const edit=(text:string)=>{change(text||null);if(text&&Number.isFinite(new Date(text+'T12:00:00').getTime()))setMonth(new Date(text+'T12:00:00'));};
 return <div className="automation-calendar-field"><span className="automation-variable-label">{label}</span><Popover open={open} onOpenChange={v=>{setOpen(v);if(v)setMonth(value?new Date(value+'T12:00:00'):new Date());}}><PopoverTrigger asChild><button type="button" aria-label={label+': '+(value||'Не задана')}><CalendarDays size={18}/>{value?dueLabel(value):'Установить дату'}</button></PopoverTrigger><PopoverContent align="start" className="automation-calendar-menu"><label>{label}<input aria-label={label} type="date" value={value||''} onInput={e=>edit(e.currentTarget.value)} onChange={e=>edit(e.target.value)}/></label><Calendar mode="single" locale={ru} weekStartsOn={1} month={month} onMonthChange={setMonth} selected={value?new Date(value+'T12:00:00'):undefined} onSelect={day=>{if(day){change(localDay(day));setOpen(false);}}}/><button type="button" onClick={()=>{change(null);setOpen(false);}}>Очистить дату</button></PopoverContent></Popover></div>;
}
export function AutomationClockField({label,value,change,timeZone}:{label:string;value:string|null|undefined;change:(time:string|null)=>void;timeZone:string}){
 const enabled=value!==undefined&&value!==null;
 return <div className="automation-clock-field"><button type="button" aria-label={label+' · '+(enabled?'убрать':'добавить')} aria-pressed={enabled} onClick={()=>change(enabled?null:'')}><Clock size={16}/>{label}</button>{enabled&&<><label>{label}<input type="time" aria-label={label} value={value||''} onInput={e=>change(e.currentTarget.value)} onChange={e=>change(e.target.value)} onBlur={e=>change(e.currentTarget.value)}/></label><small>Часовой пояс: {timeZone}</small></>}</div>;
}
