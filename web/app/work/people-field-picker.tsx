'use client';
import {useState} from 'react';
import {Check,Search,UserRound,X} from 'lucide-react';
import {Popover,PopoverContent,PopoverTrigger} from '@/components/ui/popover';
import type {Member} from '@/lib/work-types';
import {Avatar} from './ui';

export function PeopleFieldPicker({label,members,value,legacy,pending,change}:{label:string;members:Member[];value:string[];legacy?:string;pending:boolean;change:(ids:string[]|null)=>void}){
 const [open,setOpen]=useState(false),[query,setQuery]=useState('');
 const selected=new Set(value),visible=members.filter(m=>(m.name+' '+m.email).toLocaleLowerCase('ru').includes(query.trim().toLocaleLowerCase('ru')));
 const remove=(id:string)=>change(value.filter(v=>v!==id));
 return <div className="people-field-value">
  <Popover open={open} onOpenChange={v=>{setOpen(v);setQuery('');}}>
   <PopoverTrigger asChild><button type="button" className="custom-value-trigger people-field-trigger" aria-label={label} disabled={pending}>
    {value.length?value.map(id=>{const m=members.find(m=>m.id===id);return <span className="people-field-chip" key={id}><Avatar member={m} size={24}/><span>{m?.name||'Недоступный участник'}</span></span>;}):<><UserRound size={20}/><span>{legacy||'—'}</span></>}
   </button></PopoverTrigger>
   <PopoverContent className="task-picker-menu people-field-menu" align="start">
    <div className="picker-search"><Search size={16}/><input autoFocus aria-label={'Поиск участников: '+label} placeholder="Имя или электронная почта" value={query} onInput={e=>setQuery(e.currentTarget.value)}/></div>
    <div className="people-field-selection" aria-label="Выбранные участники">{value.map(id=>{const m=members.find(m=>m.id===id);return <span key={id}><Avatar member={m} size={24}/>{m?.name||'Недоступный участник'}<button type="button" disabled={pending} aria-label={'Убрать '+(m?.name||'недоступного участника')} onClick={()=>remove(id)}><X size={13}/></button></span>;})}</div>
    {legacy&&<p className="muted">Прежнее значение: {legacy}. Выберите участников для нового значения.</p>}
    {(value.length>0||legacy)&&<button type="button" disabled={pending} onClick={()=>change(null)}>Очистить значение</button>}
    <div className="people-field-options" role="group" aria-label="Участники команды">{visible.map(m=><button type="button" key={m.id} aria-pressed={selected.has(m.id)} disabled={pending||!selected.has(m.id)&&value.length>=20} onClick={()=>selected.has(m.id)?remove(m.id):change([...value,m.id])}><Avatar member={m} size={28}/><span>{m.name}<small>{m.email}</small></span>{selected.has(m.id)&&<Check size={16}/>}</button>)}{!visible.length&&<p className="muted">Участник не найден</p>}</div>
    <small className="people-field-limit" role="status">Выбрано {value.length} из 20</small>
   </PopoverContent>
  </Popover>
 </div>;
}
