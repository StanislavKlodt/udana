'use client';
import {useEffect,useRef,useState,useCallback} from 'react';
import {defaultViewSettings,viewSettingsSchema,type ViewSettings} from '@/lib/view-settings';
import {patchTaskView} from '@/lib/saved-task-views';
import {rebaseViewChanges,type DeferredViewChanges} from '@/lib/view-settings-loading';

export function useViewSettings(userId:string|undefined,screen:string,showEmptyGroupsByDefault=false){
 const [saved,setSaved]=useState<Record<string,ViewSettings>>({}),[saveState,setSaveState]=useState<'saved'|'saving'|'error'>('saved'),[reload,setReload]=useState(0);
 const current=useRef(saved),adopted=useRef(new Set<string>()),queue=useRef(Promise.resolve()),pending=useRef(new Map<string,ViewSettings>()),account=useRef<string|undefined>(undefined);
 const ready=useRef(false),generation=useRef(0),deferred=useRef(new Map<string,DeferredViewChanges>());
 const cache=useCallback(()=>{if(userId)try{localStorage.setItem('work:views:'+userId,JSON.stringify(current.current));}catch{}},[userId]);
 const persist=useCallback((key:string,value:ViewSettings)=>{
  if(!userId||account.current!==userId)return;const epoch=generation.current;
  pending.current.set(key,value);setSaveState('saving');
  queue.current=queue.current.catch(()=>{}).then(async()=>{
   if(account.current!==userId||generation.current!==epoch)return;
   try{const r=await fetch('/api/view-settings',{method:'PUT',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({userId,screen:key,settings:value})});if(!r.ok)throw Error();
    if(account.current!==userId||generation.current!==epoch)return;
    if(pending.current.get(key)===value)pending.current.delete(key);if(!pending.current.size)setSaveState('saved');
   }catch{if(account.current===userId&&generation.current===epoch)setSaveState('error');}
  });
 },[userId]);
 useEffect(()=>{
  if(account.current!==userId){
   account.current=userId;generation.current++;ready.current=false;adopted.current.clear();pending.current.clear();deferred.current.clear();current.current={};
   if(userId)try{const cached=JSON.parse(localStorage.getItem('work:views:'+userId)||'{}');for(const [key,value] of Object.entries(cached)){const parsed=viewSettingsSchema.safeParse(value);if(parsed.success)current.current[key]=parsed.data;}}catch{}
   setSaved({...current.current});setSaveState('saved');
  }
  if(!userId)return;let cancelled=false;
  void fetch('/api/view-settings',{cache:'no-store'}).then(async r=>{if(!r.ok)throw Error();return r.json() as Promise<{settings:Record<string,unknown>}>;}).then(body=>{
   if(cancelled)return;const loaded:Record<string,ViewSettings>={},overrides=new Map(pending.current);
   for(const [key,value] of Object.entries(body.settings||{})){const parsed=viewSettingsSchema.safeParse(value);if(parsed.success)loaded[key]=parsed.data;}
   for(const key of adopted.current)overrides.set(key,current.current[key]);
   const merged=rebaseViewChanges(loaded,overrides,deferred.current);deferred.current.clear();ready.current=true;
   current.current=merged.views;setSaved(merged.views);cache();
   if(!pending.current.size&&!merged.writes.size)setSaveState('saved');
   for(const [key,value] of merged.writes)persist(key,value);
  }).catch(()=>{if(!cancelled)setSaveState('error');});
  return()=>{cancelled=true;};
 },[userId,reload,cache,persist]);
 const updateScreen=useCallback((key:string,patch:Partial<ViewSettings>)=>{
  if(!userId||account.current!==userId)return;
  const base=current.current[key]||{...defaultViewSettings(key),...(key===screen&&showEmptyGroupsByDefault?{showEmptyGroups:true}:{})};
  const value=viewSettingsSchema.parse(patchTaskView(base,patch));
  current.current={...current.current,[key]:value};setSaved(current.current);cache();
  if(ready.current||adopted.current.has(key)||pending.current.has(key))persist(key,value);
  else{const changes=deferred.current.get(key)||{base,patches:[]};changes.patches.push(patch);deferred.current.set(key,changes);setSaveState(state=>state==='error'?'error':'saving');}
 },[userId,persist,cache,screen,showEmptyGroupsByDefault]);
 const update=useCallback((patch:Partial<ViewSettings>)=>updateScreen(screen,patch),[screen,updateScreen]);
 // Creation has already saved this complete personal view in its transaction.
 const adoptScreen=useCallback((key:string,value:unknown)=>{
  if(!userId||account.current!==userId)return;const parsed=viewSettingsSchema.safeParse(value);if(!parsed.success)return;
  deferred.current.delete(key);adopted.current.add(key);current.current={...current.current,[key]:parsed.data};setSaved(current.current);cache();
 },[userId,cache]);
 return {settings:saved[screen]||{...defaultViewSettings(screen),...(showEmptyGroupsByDefault?{showEmptyGroups:true}:{})},forScreen:(key:string)=>saved[key]||defaultViewSettings(key),adoptScreen,updateScreen,update,saveState,retry:()=>{if(!ready.current)setReload(v=>v+1);else for(const [key,value] of pending.current)persist(key,value);}};
}
