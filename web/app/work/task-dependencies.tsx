'use client';
import {useState} from 'react';
import {X,ChevronDown} from 'lucide-react';
import {Popover,PopoverContent,PopoverTrigger} from '@/components/ui/popover';
import {Select,SelectTrigger,SelectValue,SelectContent,SelectItem} from '@/components/ui/select';
import type {Task,WorkData,Command} from '@/lib/work-types';
import {dependencyChoices,dependencyLabel,type DependencyType} from '@/lib/dependency-types';
import {DependencyAdder} from './dependency-adder';
import './task-dependencies.css';
export function TaskDependencies({task,data,command,open}:{task:Task;data:WorkData;command:Command;open:(id:string)=>void}){
 const [pending,setPending]=useState(false),[error,setError]=useState('');
 const edges=(data.dependencies||[]).filter(d=>d.task_id===task.id||d.depends_on===task.id);
 const write=async(payload:Record<string,unknown>)=>{setPending(true);setError('');try{await command('task.dependency',payload);return true;}catch(e){setError(e instanceof Error?e.message:'Не удалось сохранить связь.');return false;}finally{setPending(false);}};
 const connect=(id:string,direction:'blocked'|'blocking')=>write({...(direction==='blocked'?{task_id:task.id,depends_on:id}:{task_id:id,depends_on:task.id}),type:'FS'});
 return <div className="field-row dependencies-field"><span>Зависимые элементы</span><div className="dependency-fields">
  {edges.map(d=>{const isBlocked=d.task_id===task.id,other=data.tasks.find(t=>t.id===(isBlocked?d.depends_on:d.task_id)),title=other?.title||'Задача без названия';return <div className="dependency-row" key={d.task_id+':'+d.depends_on}>
   <DependencyEditor direction={isBlocked?'blocked':'blocking'} title={title} value={d.type||'FS'} disabled={pending} onChange={patch=>write({...d,...patch,version:d.version})}/><button type="button" onClick={()=>other&&open(other.id)} className={other?.completed?'resolved-dependency dependency-title':'dependency-title'}>{other?.completed?'✓ ':''}{title}</button>
   <button type="button" disabled={pending} aria-label={'Убрать зависимость с задачей '+title} onClick={()=>void write({...d,remove:true})}><X size={14}/></button>
  </div>;})}
  <DependencyAdder data={data} disabled={pending} exclude={[task.id,...edges.map(d=>d.task_id===task.id?d.depends_on:d.task_id)]} onSelect={connect}/>
  {error&&<p role="alert" className="dependency-error">{error}</p>}
 </div></div>;
}
function DependencyEditor({direction,title,value,disabled,onChange}:{direction:'blocked'|'blocking';title:string;value:DependencyType;disabled:boolean;onChange:(patch:Record<string,unknown>)=>Promise<boolean>}){
 const [open,setOpen]=useState(false);
 const change=(patch:Record<string,unknown>)=>void onChange(patch).then(ok=>{if(ok)setOpen(false);});
 return <Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild><button type="button" disabled={disabled} className="dependency-type-trigger" aria-label={'Изменить зависимость с задачей '+title} title={dependencyLabel(value)}>{direction==='blocked'?'Заблокировано':'Блокирует'} · {value}<ChevronDown size={12}/></button></PopoverTrigger><PopoverContent className="dependency-editor-menu" align="start"><p>Тип зависимости</p>
  <Select value={direction} onValueChange={next=>{if(next!==direction)change({reverse:true});}}><SelectTrigger disabled={disabled} aria-label={'Направление связи с задачей '+title}><SelectValue/></SelectTrigger><SelectContent className="dependency-choice-menu"><SelectItem value="blocked">Заблокировано</SelectItem><SelectItem value="blocking">Блокирует</SelectItem></SelectContent></Select>
  <Select value={value} onValueChange={type=>{if(type!==value)change({type});}}><SelectTrigger disabled={disabled} aria-label={'Тип связи с задачей '+title}><SelectValue/></SelectTrigger><SelectContent className="dependency-choice-menu">{dependencyChoices.map(([type,text])=><SelectItem value={type} key={type}>{text}<small> · {type}</small></SelectItem>)}</SelectContent></Select>
 </PopoverContent></Popover>;
}
