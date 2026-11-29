'use client';
import {createContext,useContext,useEffect,useState,useSyncExternalStore,type ReactNode} from 'react';
import {Square,Timer,RefreshCw} from 'lucide-react';
import type {WorkData} from '@/lib/work-types';
import {WorkTimeClient,TimeRequestError,type TimeReply} from '@/lib/work-time-client';
import {trackedTimeLabel,elapsedWorkTime} from '@/lib/time-tracking';
import './work-time.css';
const Context=createContext<WorkTimeClient|null>(null);
function Scope({account,active,children}:{account:string;active:boolean;children:ReactNode}){
 const [client]=useState(()=>new WorkTimeClient(account,async(input,task,after)=>{
  const query=new URLSearchParams();if(task)query.set('task',task);if(after)query.set('after',after);
  const response=await fetch('/api/time-tracking'+(query.size?'?'+query:''),{method:input?'POST':'GET',cache:'no-store',headers:{'Content-Type':'application/json','X-Work-Account':account},...(input?{body:JSON.stringify(input)}:{})}).catch(()=>{throw Error('Нет связи с сервером. Повторите действие.');});
  let body:TimeReply&{error?:string;code?:string};try{body=await response.json();}catch{throw new TimeRequestError('Сервер временно недоступен. Повторите действие.',response.ok?502:response.status);}
  if(!body||typeof body!=='object')throw new TimeRequestError('Ответ сервера не удалось подтвердить. Повторите действие.',502);
  if(!response.ok){if(body.code==='account_changed')window.dispatchEvent(new Event('work:refresh'));throw new TimeRequestError(body.error||'Не удалось выполнить действие.',response.status,body.code==='account_changed');}if(input&&body.accountId===account)window.dispatchEvent(new Event('work:refresh'));return body;
 },typeof window==='undefined'?undefined:{getItem:k=>sessionStorage.getItem(k),setItem:(k,v)=>sessionStorage.setItem(k,v),removeItem:k=>sessionStorage.removeItem(k)}));
 useEffect(()=>{if(!active)return;client.restore();const refresh=()=>{if(!document.hidden)void client.refresh();};refresh();const timer=setInterval(refresh,5000);window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);return()=>{clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};},[client,active]);
 return <Context.Provider value={client}>{children}</Context.Provider>;
}
export function WorkTimeProvider({data,children}:{data:WorkData;children:ReactNode}){const active=(data.fieldDefinitions||[]).some(f=>f.timeKind)||!!data.timeTracking?.activeSession||!!data.timeTracking?.estimates.length||!!Object.keys(data.timeTracking?.actual||{}).length;return <Scope key={data.me.id} account={data.me.id} active={active}>{children}</Scope>;}
export function useWorkTime(){const client=useContext(Context);if(!client)throw Error('Учёту времени нужен контекст рабочего пространства.');const snapshot=useSyncExternalStore(client.subscribe,client.getSnapshot,client.getSnapshot);return {client,snapshot};}
export function useRunningWorkTime(watchedTask?:string){
 const {client,snapshot}=useWorkTime(),[tick,setTick]=useState(0);
 useEffect(()=>{if(snapshot.session?.state!=='running'||watchedTask!==undefined&&snapshot.session.task!==watchedTask)return;const id=setInterval(()=>{if(!document.hidden)setTick(Date.now());},1000);return()=>clearInterval(id);},[snapshot.session?.state,snapshot.session?.task,watchedTask]);
 const now=snapshot.now?new Date(Date.parse(snapshot.now)+Math.max(0,tick-snapshot.receivedAt)).toISOString():null;
 return {client,snapshot,elapsed:snapshot.session&&now?elapsedWorkTime(snapshot.session,now):0};
}
export function RunningWorkTime({data,open}:{data:WorkData;open:(id:string)=>void}){
 const {client,snapshot,elapsed}=useRunningWorkTime(),s=snapshot.session;
 if(s?.state!=='running'&&!snapshot.pending&&!snapshot.error)return null;
 const run=async()=>{try{if(snapshot.pending)await client.retry();else if(s)await client.execute({operation:'session.stop',id:s.id,version:s.version,requestId:crypto.randomUUID()});}catch{}};
 return <aside className="running-work-time" aria-label="Текущий учёт времени">{s?.state==='running'&&<><button className="running-work-task" onClick={()=>open(s.task)}><Timer size={18}/><span>{data.tasks.find(t=>t.id===s.task)?.title||'Задача'}<strong>{trackedTimeLabel(elapsed)}</strong></span></button><button aria-label="Остановить секундомер" disabled={snapshot.busy||!!snapshot.pending} onClick={()=>void run()}><Square size={17}/></button></>}{snapshot.pending&&<button disabled={snapshot.busy} onClick={()=>void run()}><RefreshCw size={15}/>Повторить неподтверждённое действие</button>}{snapshot.error&&<p role="alert">{snapshot.error}</p>}</aside>;
}
