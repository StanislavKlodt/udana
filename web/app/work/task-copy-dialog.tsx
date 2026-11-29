'use client';
import {useState} from 'react';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogFooter} from '@/components/ui/dialog';
import {copyChoices,copyOptionsSchema,type CopyOptions} from '@/lib/task-copy-options';
import type {Command,Task} from '@/lib/work-types';
export function TaskCopyDialog({task,command,onClose,onCreated}:{task:Task;command:Command;onClose:()=>void;onCreated:(id:string)=>void}){
 const [title,setTitle]=useState(('Дубликат задачи «'+task.title+'»').slice(0,300)),[options,setOptions]=useState<CopyOptions>(()=>copyOptionsSchema.parse({})),[busy,setBusy]=useState(false),[error,setError]=useState(''),[newId]=useState(()=>crypto.randomUUID());
 async function submit(e:React.FormEvent){e.preventDefault();setBusy(true);setError('');try{const r=await command('task.duplicate',{id:task.id,newId,title,options});onCreated(r.id);}catch(e){setError(e instanceof Error?e.message:'Не удалось создать копию.');}finally{setBusy(false);}}
 return <Dialog open onOpenChange={v=>{if(!v&&!busy)onClose();}}><DialogContent className="work-dialog task-copy-dialog"><DialogHeader><DialogTitle>Дублировать задачу</DialogTitle><DialogDescription>Выберите, что перенести в новую задачу.</DialogDescription></DialogHeader><form onSubmit={submit}><label>Название задачи<input autoFocus aria-label="Название копии" value={title} maxLength={300} required onChange={e=>setTitle(e.target.value)}/></label><fieldset disabled={busy}><legend>Использовать</legend>{copyChoices.map(([key,label])=><label key={key}><input type="checkbox" checked={options[key]} onChange={e=>setOptions(p=>({...p,[key]:e.target.checked}))}/>{label}</label>)}</fieldset>{error&&<p role="alert" className="auth-error">{error}</p>}<DialogFooter><button type="button" disabled={busy} onClick={onClose}>Отмена</button><button type="submit" className="primary" disabled={busy||!title.trim()}>{busy?'Создаём…':'Создать задачу'}</button></DialogFooter></form></DialogContent></Dialog>;
}
