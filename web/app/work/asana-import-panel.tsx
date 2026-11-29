'use client';
import {useState} from 'react';
type Bundle={format:string;created:string;data:Record<string,unknown[]>;warnings:string[]};
const kinds=['members','projects','sections','tasks','task_projects','comments','events','portfolios','portfolio_projects','asana_sources','asana_attachments'];
const labels:Record<string,string>={members:'Участники',projects:'Проекты',sections:'Разделы',tasks:'Задачи',task_projects:'Связи с проектами',comments:'Комментарии',events:'История',portfolios:'Портфели',portfolio_projects:'Проекты в портфелях',asana_sources:'Исходные записи',asana_attachments:'Вложения'};
export function AsanaImportPanel({onChange}:{onChange:()=>void}){
 const [bundle,setBundle]=useState<Bundle|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[status,setStatus]=useState(''),[verified,setVerified]=useState(false);
 async function load(file:File|undefined){if(!file)return;setError('');setVerified(false);setBundle(null);try{
  if(file.size>30000000)throw Error('Файл больше 30 МБ. Разделите выгрузку.');
  const b=JSON.parse(await file.text()) as Bundle;
  if(b.format!=='work-asana-v1'||!b.data||kinds.some(k=>!Array.isArray(b.data[k])))throw Error('Нужен подготовленный файл переноса Udana Asana.');
  setBundle(b);setStatus('Файл проверен. Можно начать перенос.');
 }catch(e){setError(e instanceof Error?e.message:'Не удалось прочитать файл.');}}
 async function run(){if(!bundle||busy)return;setBusy(true);setError('');setVerified(false);try{
  for(const kind of kinds){const rows=bundle.data[kind];for(let start=0;start<rows.length;start+=20){
   setStatus(`${labels[kind]}: ${Math.min(start+20,rows.length)} из ${rows.length}`);
   const r=await fetch('/api/asana-import',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind,rows:rows.slice(start,start+20)})});
   const result=await r.json() as {error?:string};if(!r.ok)throw Error(result.error||'Не удалось сохранить порцию данных.');
  }}
  const r=await fetch('/api/asana-import',{cache:'no-store'}),result=await r.json() as {error?:string;counts:Record<string,number>};if(!r.ok)throw Error(result.error);
  const differences=kinds.filter(k=>result.counts[k]!==bundle.data[k].length);
  if(differences.length)throw Error('Сверка количества требует внимания: '+differences.map(k=>`${labels[k]} ${result.counts[k]}/${bundle.data[k].length}`).join(', '));
  setVerified(true);setStatus('Перенос завершён. Количество записей в базе совпало с файлом выгрузки.');onChange();
 }catch(e){setError((e instanceof Error?e.message:'Ошибка переноса.')+' Уже сохранённые записи останутся. Повторный запуск не создаст дубликаты.');}finally{setBusy(false);}}
 return <section className="widget user-management"><h2>Перенос из Asana</h2><p className="muted">Проекты, задачи и история сохраняются с исходными датами и авторами. Все участники Udana получат доступ к перенесённым данным.</p><label className="work-form">Подготовленная выгрузка<input type="file" accept=".json,application/json" aria-label="Файл переноса Asana" disabled={busy} onChange={e=>void load(e.target.files?.[0])}/></label>{bundle&&<><dl className="import-counts">{kinds.map(k=><div key={k}><dt>{labels[k]}</dt><dd>{bundle.data[k].length}</dd></div>)}</dl>{bundle.warnings?.map((w,i)=><p className="muted" key={i}>{w}</p>)}<button className="primary" disabled={busy||verified} onClick={()=>void run()}>{busy?'Переносим…':verified?'Перенос проверен':'Перенести данные в Udana'}</button></>}<p role="status">{status}</p>{error&&<p className="auth-error" role="alert">{error}</p>}</section>;
}
