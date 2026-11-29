'use client';
import {useEffect,useState} from 'react';
import {z} from 'zod';
export function DraftRecoveryFixture(){
 const [ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{let live=true;void fetch('/api/work').then(r=>r.json()).then(raw=>{const result=z.object({me:z.object({id:z.string()})}).safeParse(raw);if(live){if(location.hostname==='127.0.0.1'&&result.success&&result.data.me.id==='automation-preview-owner')setReady(true);else setError('Только искусственная локальная база.');}}).catch(()=>{if(live)setError('Сначала войдите тестовым аккаунтом.');});return()=>{live=false;};},[]);
 async function command(action:string,payload:Record<string,unknown>){const r=await fetch('/api/work',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,payload})});const raw=await r.json();if(!r.ok)throw Error(z.object({error:z.string()}).parse(raw).error);return z.object({id:z.string()}).parse(raw);}
 async function seed(mode:'legacy'|'large'){
  if(!ready||busy)return;setBusy(true);try{
   const user='automation-preview-owner',task=await command('task.create',{title:mode==='legacy'?'Старая отправка без текста':'Восстановление длинного текста',project_id:'automation-preview',section_id:'automation-preview-section-0'});
   if(mode==='legacy'){
    const id=crypto.randomUUID(),html='<p>Ранее отправленный тестовый комментарий</p>';
    await command('comment.create',{task_id:task.id,id,html});
    sessionStorage.setItem('work-comment:'+user+':'+task.id,'');
    sessionStorage.setItem('work-comment:'+user+':'+task.id+':request',JSON.stringify({id,html}));
   }else{
    const clientId=crypto.randomUUID();sessionStorage.setItem('work-comment-client:v1',clientId);
    const html='<p>'+('Восстановленный длинный текст. '.repeat(3000))+'</p>',local={content:{html,editing:null,pending:null},baseVersion:0,request:null,updated:new Date().toISOString()};
    const raw=JSON.stringify({userId:user,taskId:task.id,clientId,local});
    localStorage.setItem('work-comment-buffer:v1:'+encodeURIComponent(user)+':'+encodeURIComponent(task.id)+':'+clientId,raw);
    sessionStorage.setItem('work-comment-session:v1:'+encodeURIComponent(user)+':'+encodeURIComponent(task.id),raw);
   }
   // The fixture must create a fresh document to exercise storage restoration.
   history.replaceState(null,'','/?task='+encodeURIComponent(task.id));location.reload();
  }catch(e){setError(e instanceof Error?e.message:'Не удалось создать fixture.');setBusy(false);}
 }
 return <main style={{padding:32,color:'#eee',background:'#222',minHeight:'100vh'}}><h1>Одноразовая проверка восстановления черновика</h1><p>Только искусственные аккаунт и задачи на localhost. Страница не входит в релиз.</p>{error&&<p role="alert">{error}</p>}<button disabled={!ready||busy} onClick={()=>void seed('legacy')}>Старая отправка при пустом поле</button><br/><button disabled={!ready||busy} onClick={()=>void seed('large')}>Длинный локальный текст после перезагрузки</button></main>;
}
