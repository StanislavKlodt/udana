'use client';
import {useId,useRef,useState} from 'react';
import {Plus} from 'lucide-react';
import {Popover,PopoverAnchor,PopoverContent} from '@/components/ui/popover';
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from '@/components/ui/select';
import type {WorkData} from '@/lib/work-types';
export function DependencyAdder({data,exclude,disabled,onSelect}:{data:WorkData;exclude:string[];disabled:boolean;onSelect:(id:string,direction:'blocked'|'blocking')=>Promise<boolean>}){
 const [active,setActive]=useState(false),[direction,setDirection]=useState<'blocked'|'blocking'>('blocked'),[query,setQuery]=useState(''),[cursor,setCursor]=useState(0),[choosingDirection,setChoosingDirection]=useState(false);
 const input=useRef<HTMLInputElement>(null),listId=useId();
 const choices=data.tasks.filter(t=>!t.deleted&&!exclude.includes(t.id)&&t.title.toLocaleLowerCase().includes(query.toLocaleLowerCase())).slice(0,30);
 const choose=(id:string)=>void onSelect(id,direction).then(ok=>{if(ok){setActive(false);setQuery('');setCursor(0);}});
 if(!active)return <button className="add-dependency" type="button" disabled={disabled} onClick={()=>{setQuery('');setCursor(0);setDirection('blocked');setActive(true);}}><Plus size={14}/>Добавить зависимые элементы</button>;
 return <Popover open={!choosingDirection} onOpenChange={open=>{if(!open&&!disabled)setActive(false);}}><PopoverAnchor asChild><div className="dependency-add-search">
  <Select value={direction} open={choosingDirection} onOpenChange={setChoosingDirection} onValueChange={v=>{setDirection(v as 'blocked'|'blocking');input.current?.focus();}}><SelectTrigger disabled={disabled} aria-label="Направление новой зависимости"><SelectValue/></SelectTrigger><SelectContent className="dependency-choice-menu"><SelectItem value="blocked">Заблокировано</SelectItem><SelectItem value="blocking">Блокирует</SelectItem></SelectContent></Select>
  <input ref={input} autoFocus disabled={disabled} role="combobox" aria-label="Найти зависимую задачу" aria-expanded={!choosingDirection} aria-controls={listId} aria-autocomplete="list" aria-activedescendant={choices[cursor]?listId+'-'+cursor:undefined} placeholder="Найти задачу" value={query} onChange={e=>{setQuery(e.target.value);setCursor(0);}} onKeyDown={e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();setCursor(i=>Math.max(0,Math.min(choices.length-1,i+(e.key==='ArrowDown'?1:-1))));}if(e.key==='Enter'&&choices[cursor]){e.preventDefault();choose(choices[cursor].id);}if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setActive(false);}}}/>
 </div></PopoverAnchor><PopoverContent className="dependency-search-menu" align="end" onOpenAutoFocus={e=>e.preventDefault()} onCloseAutoFocus={e=>e.preventDefault()} onInteractOutside={e=>{if(e.target instanceof Node&&input.current?.parentElement?.contains(e.target))e.preventDefault();}}>
  <div role="listbox" id={listId} aria-label="Задачи для зависимости">{choices.map((t,i)=><button type="button" role="option" aria-selected={i===cursor} id={listId+'-'+i} key={t.id} disabled={disabled} onMouseEnter={()=>setCursor(i)} onClick={()=>choose(t.id)}><span>{t.title||'Без названия'}</span><small>{data.projects.filter(p=>data.links.some(l=>l.task_id===t.id&&l.project_id===p.id)).map(p=>p.name).join(', ')}</small></button>)}{!choices.length&&<p role="status">Задачи не найдены</p>}</div>
 </PopoverContent></Popover>;
}
