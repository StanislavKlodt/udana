'use client';
import {useEffect,useRef,useState} from 'react';
import {activeCsvJob,type CsvJob,type CsvJobStatus} from '@/lib/csv-jobs';
export function useCsvJob(id:string|undefined,account:string,finish:(settings:unknown)=>Promise<void>,error:(message:string)=>void,endpoint='/api/csv-import'){
 const [job,setJob]=useState<CsvJob|null>(null),[revision,setRevision]=useState(0),callbacks=useRef({finish,error});
 useEffect(()=>{callbacks.current={finish,error};},[finish,error]);
 useEffect(()=>{
  let stopped=false,timer:ReturnType<typeof setTimeout>|undefined;
  const poll=async()=>{
   if(!id){setJob(null);return;}
   try{
    const response=await fetch(endpoint+'?id='+encodeURIComponent(id),{cache:'no-store'});
    const value=await response.json() as CsvJobStatus;if(stopped)return;
    if(!response.ok){callbacks.current.error(value.error||'Не удалось проверить импорт.');if([401,403,404].includes(response.status))return;throw Error('Temporary status failure');}
    if(value.accountId!==account){callbacks.current.error('Учётная запись изменилась. Повторите вход.');return;}
    callbacks.current.error('');
    setJob(value.job||null);
    if(value.done){await callbacks.current.finish(value.result?.viewSettings);return;}
    if(value.job&&['failed','cancelled'].includes(value.job.state))callbacks.current.error(value.job.error||'Импорт не выполнен. Проверьте файл заново.');
    // Admission can still be in flight when recovery's first GET arrives.
    if(activeCsvJob(value.job)||!value.job)timer=setTimeout(poll,value.job?1000:3000);
   }catch{if(!stopped){callbacks.current.error('Не удалось проверить состояние. Проверка повторится автоматически.');timer=setTimeout(poll,3000);}}
  };
  timer=setTimeout(poll,0);return()=>{stopped=true;clearTimeout(timer);};
 },[id,account,revision,endpoint]);
 return {job,active:activeCsvJob(job),wake:()=>setRevision(v=>v+1)};
}
