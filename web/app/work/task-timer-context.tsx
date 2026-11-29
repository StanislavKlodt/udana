'use client';
import {createContext,useContext,useEffect,useState,useSyncExternalStore,type ReactNode} from 'react';
import type {WorkData} from '@/lib/work-types';
import {TaskTimerClient,type TaskTimerReply} from '@/lib/task-timer-client';
import {readTaskTimerReply} from '@/lib/task-timer-transport';
export {TimerRequestError} from '@/lib/task-timer-transport';
const TimerContext=createContext<TaskTimerClient|null>(null);
function TimerScope({account,active,children}:{account:string;active:boolean;children:ReactNode}){
 const [client]=useState(()=>new TaskTimerClient(account,async input=>{
  const response=await fetch('/api/task-timers',{method:input?'POST':'GET',cache:'no-store',headers:{'Content-Type':'application/json','X-Work-Account':account},...(input?{body:JSON.stringify(input)}:{})}).catch(()=>{throw Error('Нет связи с сервером. Повторите действие.');});
  const body:TaskTimerReply=await readTaskTimerReply(response);if(input&&body.accountId===account)window.dispatchEvent(new Event('work:refresh'));return body;
 }));
 useEffect(()=>{
  if(!active)return;const refresh=()=>{if(!document.hidden)void client.refresh();};
  refresh();const interval=setInterval(refresh,5000);window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
  return()=>{clearInterval(interval);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[client,active]);
 return <TimerContext.Provider value={client}>{children}</TimerContext.Provider>;
}
export function TaskTimerProvider({data,children}:{data:WorkData;children:ReactNode}){
 const active=(data.fieldDefinitions||Object.values(data.projectFields||{}).flat()).some(f=>f.type==='timer');
 return <TimerScope key={data.me.id} account={data.me.id} active={active}>{children}</TimerScope>;
}
export function useTaskTimers(){
 const client=useContext(TimerContext);if(!client)throw Error('Timer editor requires its workspace provider.');
 const snapshot=useSyncExternalStore(client.subscribe,client.getSnapshot,client.getSnapshot);return {client,snapshot};
}
