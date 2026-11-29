'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {Zap} from 'lucide-react';
import {toast} from 'sonner';
import type {TaskAutomationCommand} from '@/lib/automation-task-server';
type Pending={id:string;requestId:string;task:string;eventId?:string};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function useTaskAutomationCommands(task:string,member:string,open:boolean,beforeRun:()=>Promise<void>){
 const [commands,setCommands]=useState<TaskAutomationCommand[]>([]),[loading,setLoading]=useState(false),[error,setError]=useState(''),[revision,setRevision]=useState(0),[busy,setBusy]=useState(false),[pending,setPending]=useState<Pending|null>(null);
 const flight=useRef(false),key='work:manual-automation:'+member+':'+task;
 useEffect(()=>{const timer=setTimeout(()=>{try{const value=JSON.parse(sessionStorage.getItem(key)||'null') as Pending|null;if(value&&value.task===task&&uuid.test(value.id)&&uuid.test(value.requestId)&&(!value.eventId||/^[1-9]\d{0,18}$/.test(value.eventId)))setPending(value);}catch{}},0);return()=>clearTimeout(timer);},[key,task]);
 const remember=useCallback((value:Pending|null)=>{setPending(value);try{if(value)sessionStorage.setItem(key,JSON.stringify(value));else sessionStorage.removeItem(key);}catch{}},[key]);
 useEffect(()=>{
  if(!open)return;const abort=new AbortController();queueMicrotask(()=>{if(!abort.signal.aborted){setLoading(true);setError('');}});
  fetch('/api/project-automations?task='+encodeURIComponent(task),{cache:'no-store',signal:abort.signal}).then(async response=>{const body=await response.json() as {commands:TaskAutomationCommand[];error?:string};if(!response.ok)throw Error(body.error||'Команды недоступны.');if(!Array.isArray(body.commands))throw Error('Ответ сервера неполный.');setCommands(body.commands);}).catch(e=>{if(e.name!=='AbortError')setError(e.message);}).finally(()=>{if(!abort.signal.aborted)setLoading(false);});return()=>abort.abort();
 },[open,task,revision]);
 useEffect(()=>{
  if(!pending?.eventId)return;const abort=new AbortController();let timer:ReturnType<typeof setTimeout>;
  const check=async()=>{
   try{
    const response=await fetch('/api/project-automations?task='+encodeURIComponent(task)+'&rule='+pending.id+'&run='+pending.eventId,{cache:'no-store',signal:abort.signal}),body=await response.json() as {status:string;finished:boolean;error?:string};
    if(!response.ok)throw Error(body.error||'Результат временно недоступен.');
    if(body.finished){remember(null);setError('');window.dispatchEvent(new Event('work:refresh'));if(body.status==='success')toast.success('Автоматизация выполнена');else if(body.status==='skipped')toast.info('Автоматизация пропущена: правило выключено или условия не подходят');else toast.error(body.error||'Автоматизация завершилась с ошибкой');return;}
   }catch(e){if(abort.signal.aborted)return;setError((e as Error).message);}
   if(!abort.signal.aborted)timer=setTimeout(()=>void check(),2000);
  };
  void check();return()=>{abort.abort();clearTimeout(timer);};
 // The receipt remains recoverable when a task is closed or the page reloads.
 },[pending?.eventId,pending?.id,task,key,remember]);
 async function send(existing?:Pending,rule?:TaskAutomationCommand){
  if(flight.current||pending&&!existing)return;flight.current=true;setBusy(true);setError('');let request=existing,confirmed=false;
  try{
   if(!request){await beforeRun();request={id:rule!.id,requestId:crypto.randomUUID(),task};remember(request);}
   const response=await fetch('/api/project-automations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'rule.run',payload:{id:request.id,requestId:request.requestId,task:request.task}})}),body=await response.json() as {queued?:boolean;eventId?:string;ruleId?:string;taskId?:string;error?:string};
   if(!response.ok){confirmed=response.status<500;throw Error(body.error||'Не удалось запустить автоматизацию.');}
   if(!body.queued||!/^[1-9]\d{0,18}$/.test(String(body.eventId))||body.ruleId!==request.id||body.taskId!==task)throw Error('Ответ сервера неполный.');
   confirmed=true;remember({...request,eventId:String(body.eventId)});toast.info('Автоматизация в очереди');
  }catch(e){if(confirmed)remember(null);setError(request&&!confirmed?'Ответ сервера не получен. Повторите запуск — тот же запрос не создаст дубль.':(e as Error).message);}
  finally{flight.current=false;setBusy(false);}
 }
 const menu=<>{loading&&<p role="status">Загрузка автоматизаций…</p>}{commands.map(command=><button type="button" key={command.id} disabled={busy||!!pending} title={command.projectName+' · '+command.name} onClick={()=>void send(undefined,command)}><Zap size={16}/>{command.label}</button>)}{pending?.eventId&&<p role="status">Автоматизация выполняется…</p>}{pending&&!pending.eventId&&<button type="button" disabled={busy} onClick={()=>void send(pending)}><Zap size={16}/>Повторить запуск автоматизации</button>}{error&&<p role="alert">{error}</p>}{error&&!pending&&<button type="button" disabled={loading||busy} onClick={()=>setRevision(v=>v+1)}>Обновить команды</button>}</>;
 return {menu};
}
