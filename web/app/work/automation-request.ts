'use client';
import {useRef,useState} from 'react';
import type {ProjectAutomation} from '@/lib/automation-draft';
type Request={action:string;payload:Record<string,unknown>};
type Pending={request:Request;accept:(rule:ProjectAutomation)=>void|Promise<void>};
export function useAutomationRequest(){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[uncertain,setUncertain]=useState(false);
 const flight=useRef(false),pending=useRef<Pending|null>(null);
 async function send(current:Pending){
  if(flight.current)return;flight.current=true;setBusy(true);setError('');let confirmed=false;
  try{
   const response=await fetch('/api/project-automations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(current.request)});
   const body=await response.json() as {rule?:ProjectAutomation;error?:string};
   if(!response.ok){confirmed=response.status<500;throw Error(body.error||'Не удалось изменить правило.');}
   if(!body.rule)throw Error('Сервер не вернул сохранённое правило.');
   confirmed=true;
   pending.current=null;setUncertain(false);flight.current=false;setBusy(false);
   await current.accept(body.rule);
  }catch(e){
   if(confirmed){pending.current=null;setUncertain(false);}else {pending.current=current;setUncertain(true);}
   setError(confirmed?(e as Error).message:'Ответ сервера не получен. Повторите этот же запрос — изменение не продублируется.');
  }finally{flight.current=false;setBusy(false);}
 }
 function execute(action:string,payload:Record<string,unknown>,accept:Pending['accept']){if(flight.current||pending.current)return;return send({request:{action,payload:{...payload,requestId:crypto.randomUUID()}},accept});}
 return {busy,error,uncertain,execute,retry:()=>pending.current?send(pending.current):undefined};
}
