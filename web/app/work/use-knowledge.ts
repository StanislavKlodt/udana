'use client';
import {useCallback,useEffect,useState} from 'react';
import type {KnowledgeData,KnowledgePage} from '@/lib/knowledge-types';
export async function knowledgeRequest<T>(action:string,payload:unknown):Promise<T>{
 const r=await fetch('/api/knowledge',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,payload})});const body=await r.json() as T&{error?:string};if(!r.ok)throw new Error(body.error||'Не удалось сохранить изменения.');return body;
}
export function useKnowledge(active:boolean,user?:string){
 const [data,setData]=useState<KnowledgeData>({pages:[],folders:[],files:[]}),[error,setError]=useState(''),[loading,setLoading]=useState(false);
 const refresh=useCallback(async()=>{if(!user)return;setLoading(true);try{const r=await fetch('/api/knowledge',{cache:'no-store'});const body=await r.json() as KnowledgeData&{error?:string};if(!r.ok)throw new Error(body.error||'Не удалось загрузить базу знаний.');setData(body);setError('');}catch(e){setError(e instanceof Error?e.message:'Нет связи с сервером.');}finally{setLoading(false);}},[user]);
 useEffect(()=>{if(!active)return;void refresh();const timer=setInterval(()=>{if(!document.hidden)void refresh();},10000);return()=>clearInterval(timer);},[active,refresh]);
 return {data,error,loading,refresh};
}
export function useKnowledgeSearch(query:string,active:boolean,deleted=false){
 const [pages,setPages]=useState<Pick<KnowledgePage,'id'|'title'|'author'|'updated'>[]>([]),[error,setError]=useState('');
 useEffect(()=>{if(!active){setPages([]);return;}setPages([]);const controller=new AbortController();const timer=setTimeout(()=>{void fetch('/api/knowledge?q='+encodeURIComponent(query)+(deleted?'&deleted=1':''),{cache:'no-store',signal:controller.signal}).then(async r=>{const body=await r.json() as {pages:Pick<KnowledgePage,'id'|'title'|'author'|'updated'>[];error?:string};if(!r.ok)throw new Error(body.error||'Поиск недоступен.');if(!controller.signal.aborted){setPages(body.pages);setError('');}}).catch(e=>{if(!controller.signal.aborted){setPages([]);setError(e.message);}});},180);return()=>{clearTimeout(timer);controller.abort();};},[query,active,deleted]);
 return {pages,error};
}
