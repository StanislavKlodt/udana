'use client';
import {useState} from 'react';
import {CalendarDays} from 'lucide-react';
import {Calendar} from '@/components/ui/calendar';
import {Popover,PopoverContent,PopoverTrigger} from '@/components/ui/popover';
import {ru} from 'react-day-picker/locale';
import {localDay} from './ui';
export function TimeReportDay({value,change,label}:{value:string;change:(day:string)=>void;label:string}){
 const [open,setOpen]=useState(false);
 return <div className="time-report-day"><input type="date" aria-label={label} value={value} onChange={e=>change(e.target.value)}/><Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild><button type="button" aria-label={'Календарь: '+label}><CalendarDays size={15}/></button></PopoverTrigger><PopoverContent className="time-report-day-picker"><Calendar mode="single" locale={ru} weekStartsOn={1} selected={value?new Date(value+'T12:00:00'):undefined} defaultMonth={value?new Date(value+'T12:00:00'):new Date()} onSelect={day=>{if(day){change(localDay(day));setOpen(false);}}}/><button type="button" onClick={()=>{change('');setOpen(false);}}>Очистить дату</button></PopoverContent></Popover></div>;
}
