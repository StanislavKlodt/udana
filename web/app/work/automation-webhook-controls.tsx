'use client';
import {useEffect,useState} from 'react';
import type {AutomationTrigger} from '@/lib/automation-types';
export type WebhookSetup={ruleId:string;projectId:string;readOnly:boolean;ready:(id:string)=>void};
type State={url:string;sample:unknown;taskId:string|null;receivedAt:string|null};
export function AutomationWebhookControls({trigger,setup}:{trigger:AutomationTrigger;setup:WebhookSetup}){
 const [state,setState]=useState<State|null>(null),[error,setError]=useState(''),[copied,setCopied]=useState(false),[revision,setRevision]=useState(0);
 const {ruleId,projectId,readOnly,ready}=setup;
 const path='/api/rule-triggers/'+trigger.id+'/run',url=state?.url||(readOnly?path:'');
 useEffect(()=>{
  let cancelled=false;
  if(readOnly)return;
  async function load(){try{
   const response=await fetch('/api/project-automations/webhooks',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ruleId,projectId,triggerId:trigger.id})});
   const data=await response.json() as State&{error?:string};if(!response.ok)throw Error(data.error||'Не удалось подготовить адрес.');
   if(!cancelled){setState(data);setError('');ready(trigger.id);}
  }catch(e){if(!cancelled){setError(e instanceof Error?e.message:'Нет соединения.');ready('');}}}
  void load();return ()=>{cancelled=true;};
 },[trigger.id,ruleId,projectId,readOnly,ready,revision]);
 return <div className="automation-webhook-controls">
 <label>Адрес входящего запроса<input readOnly aria-label="Адрес входящего запроса" value={url} placeholder="Подготавливается…"/></label>
 <button type="button" disabled={!url} onClick={async()=>{try{await navigator.clipboard.writeText(new URL(url,location.origin).href);setCopied(true);}catch{setError('Не удалось скопировать. Выделите адрес вручную.');}}}>{copied?'Скопировано':'Копировать адрес'}</button>
 {error&&<p role="alert" className="automation-note">{error}</p>}
 {readOnly?<p className="automation-note">Источник и данные запроса настраивает владелец этого правила.</p>:<>
 <p className="automation-note">Отправьте POST в формате JSON с ID задачи в data.resource. Токен для заголовка Authorization создаётся в настройках вашего профиля.</p>
 <button type="button" onClick={()=>setRevision(v=>v+1)}>Обновить данные запроса</button>
 {state?.receivedAt?<details><summary>Последний запрос · {new Date(state.receivedAt).toLocaleString('ru')}</summary><p className="automation-note">Задача: {state.taskId}</p><pre>{JSON.stringify(state.sample,null,2)}</pre></details>:<p className="automation-note">Запрос ещё не получен. В черновике данные сохраняются без выполнения действий.</p>}
 </>}
 </div>;
}
