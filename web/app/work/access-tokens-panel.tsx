'use client';
import {useEffect,useState} from 'react';
type Token={id:string;name:string;prefix:string;created:string;expires_at:string|null;revoked_at:string|null;invalidated:boolean};
type Creation={name:string;days:number|null;requestId:string};
export function AccessTokensPanel(){
 const [tokens,setTokens]=useState<Token[]>([]),[name,setName]=useState(''),[days,setDays]=useState('90'),[busy,setBusy]=useState(false),[error,setError]=useState(''),[secret,setSecret]=useState<{id:string;token:string}|null>(null),[pending,setPending]=useState<Creation|null>(null),[copied,setCopied]=useState(false);
 async function load(){const response=await fetch('/api/access-tokens');const data=await response.json() as {error?:string;tokens:Token[];id:string;token:string|null};if(!response.ok)throw Error(data.error);setTokens(data.tokens);}
 useEffect(()=>{let stopped=false;void fetch('/api/access-tokens').then(async r=>{const data=await r.json() as {error?:string;tokens:Token[]};if(!r.ok)throw Error(data.error);if(!stopped)setTokens(data.tokens);}).catch(e=>{if(!stopped)setError(e.message);});return ()=>{stopped=true;};},[]);
 async function create(){
  const payload=pending||{name:name.trim(),days:days==='none'?null:Number(days),requestId:crypto.randomUUID()};setPending(payload);setBusy(true);setError('');
  try{const response=await fetch('/api/access-tokens',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'create',payload})});const data=await response.json() as {error?:string;tokens:Token[];id:string;token:string|null};
   if(!response.ok){setPending(null);throw Error(data.error);}setPending(null);setName('');setCopied(false);
   if(data.token)setSecret({id:data.id,token:data.token});else setError('Токен уже создан, но его полный текст показывается один раз. Отзовите этот токен в списке и создайте новый.');
   await load();
  }catch(e){setError(e instanceof Error?e.message:'Не удалось создать токен.');}finally{setBusy(false);}
 }
 async function revoke(id:string){setBusy(true);setError('');try{const response=await fetch('/api/access-tokens',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'revoke',payload:{id}})});const data=await response.json() as {error?:string;tokens:Token[];id:string;token:string|null};if(!response.ok)throw Error(data.error);if(secret?.id===id)setSecret(null);await load();}catch(e){setError(e instanceof Error?e.message:'Не удалось отозвать токен.');}finally{setBusy(false);}}
 return <section className="api-token-panel work-form"><h3>Доступ для внешних автоматизаций</h3>
 <p className="muted">Токен позволяет сервису отправлять запросы в ваши автоматизации Udana. Не передавайте ему пароль аккаунта.</p>
 <label>Название токена<input maxLength={100} value={name} disabled={busy||!!pending} onChange={e=>setName(e.target.value)} placeholder="Например, сервер автоматизаций"/></label>
 <label>Срок действия<select value={days} disabled={busy||!!pending} onChange={e=>setDays(e.target.value)}><option value="30">30 дней</option><option value="90">90 дней</option><option value="365">365 дней</option><option value="none">Без срока</option></select></label>
 <button type="button" disabled={busy||!pending&&!name.trim()} onClick={()=>void create()}>{busy?'Подождите…':pending?'Повторить запрос':'Создать токен'}</button>
 {pending&&!busy&&<button type="button" onClick={()=>{setPending(null);void load().catch(e=>setError(e.message));}}>Отменить повтор и обновить список</button>}
 {secret&&<div><p>Сохраните токен сейчас: повторно посмотреть его нельзя.</p><input type="password" autoComplete="off" readOnly aria-label="Новый токен доступа" value={secret.token}/><button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(secret.token);setCopied(true);}catch{setError('Не удалось скопировать токен.');}}}>{copied?'Скопировано':'Копировать токен'}</button><button type="button" onClick={()=>setSecret(null)}>Скрыть токен</button></div>}
 {error&&<p role="alert">{error}</p>}
 <ul>{tokens.map(t=><li key={t.id}><strong>{t.name}</strong><span> · {t.prefix}… · {t.revoked_at?'Отозван':t.invalidated?'Недействителен':t.expires_at?new Date(t.expires_at)<=new Date()?'Истёк':'До '+new Date(t.expires_at).toLocaleDateString('ru'):'Без срока'}</span>{!t.revoked_at&&<button type="button" disabled={busy} onClick={()=>void revoke(t.id)}>Отозвать {t.name}</button>}</li>)}</ul>
 </section>;
}
