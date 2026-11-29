'use client';
import {useEffect,useRef,useState} from 'react';
import type {Task,Command} from '@/lib/work-types';
import {ScheduleCancelled} from '@/lib/work-command-error';
// Keep text in the field after conflicts or connection failures; never silently rebase a colleague's edit.
export function useTaskSave(task:Task,command:Command){
 const current=useRef(task),version=useRef(task.version),tail=useRef<Promise<unknown>>(Promise.resolve());
 const failedPatch=useRef<Record<string,unknown>|null>(null);
 const [state,setState]=useState<'saved'|'saving'|'error'>('saved'),[error,setError]=useState(''),[failed,setFailed]=useState<Record<string,unknown>|null>(null);
 useEffect(()=>{current.current=task;if(state==='saved')version.current=task.version;},[task,state]);
 const save=(patch:Record<string,unknown>,rebase=false)=>{
  const previousFailure=failedPatch.current,previousError=error;
  setState('saving');setError('');const operation=tail.current.catch(()=>{}).then(async()=>{
   const combined={...failedPatch.current,...patch};
   if(failedPatch.current?.customValues&&patch.customValues)combined.customValues={...(failedPatch.current.customValues as Record<string,unknown>),...(patch.customValues as Record<string,unknown>)};
   try{if(failedPatch.current&&!rebase)throw new Error('Предыдущая правка не сохранена. Проверьте новую версию и повторите сохранение.');const r=await command('task.update',{id:current.current.id,version:rebase?current.current.version:version.current,...combined});version.current=r.version;failedPatch.current=null;setFailed(null);setState('saved');return r;}
   catch(e){if(e instanceof ScheduleCancelled){failedPatch.current=previousFailure;setFailed(previousFailure);setError(previousFailure?previousError:'');setState(previousFailure?'error':'saved');if(!previousFailure&&tail.current===operation)tail.current=Promise.resolve();throw e;}failedPatch.current=combined;setFailed(combined);setError(e instanceof Error?e.message:'Не удалось сохранить');setState('error');throw e;}
  });tail.current=operation;return operation;
 };
 return {save,state,error,failed,retry:()=>failed?save(failed,true):Promise.resolve(),flush:()=>tail.current};
}
