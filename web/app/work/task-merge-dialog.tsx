'use client';
import {useRef,useState} from 'react';
import {Search,Check,GitMerge} from 'lucide-react';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogFooter} from '@/components/ui/dialog';
import type {Command,Task,WorkData} from '@/lib/work-types';
import {ProjectIcon} from './project-icon';
export function TaskMergeDialog({task,data,command,onClose,onMerged}:{task:Task;data:WorkData;command:Command;onClose:()=>void;onMerged:(id:string)=>void}){
 const [query,setQuery]=useState(''),[selected,setSelected]=useState<Task|null>(null),[sourceVersion,setSourceVersion]=useState(task.version),[operationId,setOperationId]=useState(()=>crypto.randomUUID()),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const pending=useRef(false);
 const results=data.tasks.filter(t=>t.id!==task.id&&!t.deleted&&!data.taskDetails?.[t.id]?.mergedInto&&t.title.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
 function choose(t:Task){setSelected(t);setOperationId(crypto.randomUUID());setError('');}
 async function submit(e:React.FormEvent){
  e.preventDefault();if(!selected||pending.current)return;pending.current=true;setBusy(true);setError('');
  try{const r=await command('task.merge',{id:task.id,target_id:selected.id,version:sourceVersion,targetVersion:selected.version,operationId});onMerged(r.id);}
  catch(e){setError(e instanceof Error?e.message:'Не удалось объединить задачи.');}
  finally{pending.current=false;setBusy(false);}
 }
 return <Dialog open onOpenChange={v=>{if(!v&&!pending.current)onClose();}}><DialogContent className="work-dialog task-merge-dialog"><DialogHeader><DialogTitle>Объединить дубликаты задач</DialogTitle><DialogDescription>Эта задача будет закрыта как дубликат. Её теги, участники, отметки «нравится», зависимые элементы и обратная ссылка будут добавлены в выбранную задачу.</DialogDescription></DialogHeader><form onSubmit={submit}><label className="merge-search"><Search size={18}/><input autoFocus aria-label="Найти основную задачу" placeholder="Найти задачу для объединения…" value={query} disabled={busy} onChange={e=>setQuery(e.target.value)}/></label><div className="merge-task-results" role="group" aria-label="Задачи для объединения">{results.map(t=>{const projects=data.projects.filter(p=>data.links.some(l=>l.task_id===t.id&&l.project_id===p.id));return <button type="button" key={t.id} disabled={busy} aria-pressed={selected?.id===t.id} onClick={()=>choose(t)}><span>{t.title||'Без названия'}<small>{projects.map(p=><span className="project-chip" key={p.id}><ProjectIcon project={p} small/>{p.name}</span>)}</small></span>{selected?.id===t.id&&<Check size={17}/>}</button>;})}{!results.length&&<p className="muted">Задачи не найдены.</p>}</div>{selected&&<p className="merge-selected">Основная задача: <strong>{selected.title||'Без названия'}</strong></p>}{error&&<div role="alert" className="error-banner">{error}<button type="button" disabled={busy} onClick={()=>{setSourceVersion(task.version);setSelected(current=>data.tasks.find(t=>t.id===current?.id)||null);setOperationId(crypto.randomUUID());setError('');}}>Обновить выбор</button></div>}<DialogFooter><button type="button" disabled={busy} onClick={onClose}>Отмена</button><button type="submit" className="primary" disabled={!selected||busy}><GitMerge size={16}/>{busy?'Объединяем…':'Объединить задачи'}</button></DialogFooter></form></DialogContent></Dialog>;
}
export function TaskMergeLinks({task,data,open}:{task:Task;data:WorkData;open:(id:string)=>void}){
 const detail=data.taskDetails?.[task.id];if(!detail?.mergedInto&&!detail?.mergedFrom?.length)return null;
 const link=(id:string)=><button type="button" key={id} onClick={()=>open(id)}>{data.tasks.find(t=>t.id===id)?.title||'Задача без названия'}</button>;
 return <section className="task-merge-links" aria-label="Объединённые задачи">{detail.mergedInto?<p>Эта задача закрыта как дубликат: {link(detail.mergedInto)}</p>:null}{detail.mergedFrom?.length?<details><summary>Объединённые дубликаты · {detail.mergedFrom.length}</summary>{detail.mergedFrom.map(link)}</details>:null}</section>;
}
