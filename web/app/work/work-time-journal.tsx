'use client';
import {useEffect,useRef,useState} from 'react';
import {Pencil,Trash2,Plus} from 'lucide-react';
import type {WorkData} from '@/lib/work-types';
import {enteredOnInZone,trackedTimeLabel,type TimeEntry,type TimeTrackingCommand} from '@/lib/time-tracking';
import {timeEntryDayLabel} from '@/lib/time-fields';
import {journalDraft,journalChange,journalDraftDelta,type JournalDraft} from '@/lib/time-journal-draft';
import type {TimeTaskReply} from '@/lib/work-time-client';
import {useWorkTime} from './work-time-context';

export function WorkTimeJournal({data,task,project,journal,refresh,close,sessionControls}:{data:WorkData;task:string;project?:string;journal:TimeTaskReply;refresh:()=>Promise<void>;close:()=>void;sessionControls:React.ReactNode}){
 const {client,snapshot}=useWorkTime(),[drafts,setDrafts]=useState<Record<string,JournalDraft>>({}),[editing,setEditing]=useState<string|null>(null),[error,setError]=useState(''),[page,setPage]=useState<TimeTaskReply|null>(null),[loading,setLoading]=useState(false),[removed,setRemoved]=useState<TimeEntry[]>([]);
 const submitted=useRef<TimeTrackingCommand|null>(null),flight=useRef(false),links=data.links.filter(l=>l.task_id===task),current=page||journal;
 useEffect(()=>{if(!submitted.current||snapshot.lastAcknowledged!==submitted.current.requestId)return;let cancelled=false;void refresh().then(()=>{if(!cancelled){setDrafts({});setEditing(null);setPage(null);submitted.current=null;}}).catch(e=>{if(!cancelled)setError(e.message);});return()=>{cancelled=true;};},[snapshot.lastAcknowledged,refresh]);
 const today=enteredOnInZone(snapshot.now||new Date().toISOString(),data.scheduleContext?.timeZone||'UTC'),buffer=Object.values(drafts),total=Math.max(0,journal.own.actualMilliseconds+buffer.reduce((sum,d)=>sum+journalDraftDelta(d),0)),busy=snapshot.busy||!!snapshot.pending;
 const mayEdit=(e:TimeEntry)=>data.me.role==='admin'||e.member===data.me.id||e.createdBy===data.me.id;
 const put=(d:JournalDraft)=>setDrafts(old=>({...old,[d.id]:d}));
 const add=()=>{if(buffer.length>=100){setError('Сохраните текущие изменения перед добавлением новых записей.');return;}const id=crypto.randomUUID();put({id,original:null,duration:'',day:today,member:data.me.id,project:links.find(l=>l.project_id===project)?.project_id||links[0]?.project_id||'',description:'',removed:false});setEditing(id);};
 const edit=(e:TimeEntry)=>{if(!drafts[e.id])put(journalDraft(e));setEditing(e.id);};
 const remove=(e:TimeEntry)=>{put({...drafts[e.id]||journalDraft(e),removed:true});setEditing(null);};
 async function save(){
  if(flight.current)return;setError('');let command:TimeTrackingCommand;
  try{const changes=buffer.map(d=>journalChange(d,task)).filter(c=>c!==null);if(!changes.length){close();return;}command={operation:'journal.save',task,changes,requestId:crypto.randomUUID()};}catch(e){setError((e as Error).message);return;}
  flight.current=true;submitted.current=command;
  try{const result=await client.execute(command);setRemoved(result.entries?.filter(e=>e.deleted)||[]);await refresh();setDrafts({});setEditing(null);setPage(null);submitted.current=null;}catch(e){setError((e as Error).message);if(!client.getSnapshot().pending)submitted.current=null;}finally{flight.current=false;}
 }
 const retry=async()=>{if(flight.current)return;flight.current=true;setError('');try{const pending=client.getSnapshot().pending,result=await client.retry();await refresh();setPage(null);if(pending?.operation==='journal.save'&&pending.task===task){setRemoved(result.entries?.filter(e=>e.deleted)||[]);setDrafts({});setEditing(null);submitted.current=null;}}catch(e){setError((e as Error).message);}finally{flight.current=false;}};
 const restore=async()=>{if(flight.current||!removed.length)return;flight.current=true;setError('');try{await client.execute({operation:'journal.save',task,changes:removed.map(e=>({operation:'entry.restore',id:e.id,version:e.version})),requestId:crypto.randomUUID()});setRemoved([]);await refresh();setPage(null);}catch(e){setError((e as Error).message);}finally{flight.current=false;}};
 const records=[...buffer.filter(d=>!d.original).map(d=>({id:d.id,entry:null,draft:d})),...current.entries.map(entry=>({id:entry.id,entry,draft:drafts[entry.id]}))];
 return <><div className="work-time-journal-body">
  <div className="work-time-summary"><div><small>Фактическое время</small><strong>{trackedTimeLabel(total)}</strong>{buffer.length>0&&<small>С учётом черновика</small>}</div><div><small>Текущий сеанс</small>{sessionControls}</div></div>
  <div className="work-time-records">{records.map(({id,entry,draft})=>{
   const d=draft,active=editing===id&&!d?.removed;
   return <article className={'work-time-entry'+(d?.removed?' time-entry-removed':'')} key={id}><div>
    {active&&d?<fieldset className="work-time-form" disabled={busy}>
     <label>Длительность<input autoFocus aria-label={'Длительность записи '+id} placeholder="ч:мм" value={d.duration} onChange={e=>put({...d,duration:e.target.value})}/></label>
     <label>Дата<input aria-label={'Дата записи '+id} type="date" value={d.day} onInput={e=>put({...d,day:e.currentTarget.value})} onChange={e=>put({...d,day:e.target.value})}/></label>
     <label>Сотрудник<select aria-label={'Сотрудник записи '+id} value={d.member} onChange={e=>put({...d,member:e.target.value})}>{data.members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
     <label>Проект<select aria-label={'Проект записи '+id} value={d.project} onChange={e=>put({...d,project:e.target.value})}><option value="">Без проекта</option>{d.project&&!links.some(l=>l.project_id===d.project)&&<option value={d.project}>Прежний проект · больше не связан</option>}{links.map(l=><option key={l.project_id} value={l.project_id}>{data.projects.find(p=>p.id===l.project_id)?.name||'Проект'}</option>)}</select></label>
     <label>Описание<textarea aria-label={'Описание записи '+id} maxLength={3000} value={d.description} onChange={e=>put({...d,description:e.target.value})}/></label>
     <button type="button" onClick={()=>setEditing(null)}>Готово</button>
    </fieldset>:<><strong>{d?(()=>{try{return trackedTimeLabel(d.removed?d.original?.durationMilliseconds||0:(d.original?.durationMilliseconds||0)+journalDraftDelta(d));}catch{return d.duration||'Введите время';}})():trackedTimeLabel(entry!.durationMilliseconds)}</strong><span>{data.members.find(m=>m.id===(d?.member||entry?.member))?.name||'Недоступный участник'} · {timeEntryDayLabel(d?.day||entry!.enteredOn,today)}</span>{(d?d.project:entry?.project)&&<small>{data.projects.find(p=>p.id===(d?.project??entry?.project))?.name||'Проект удалён'}</small>}{(d?.description||entry?.description)&&<p>{d?.description??entry?.description}</p>}{d?.removed&&<small>Будет удалена после сохранения</small>}</>}
   </div>{d?.removed?<button disabled={busy} onClick={()=>put({...d,removed:false})}>Вернуть</button>:<>
    <button aria-label={'Изменить запись времени '+id} disabled={busy||!!entry&&!mayEdit(entry)} onClick={()=>{if(entry)edit(entry);else setEditing(id);}}><Pencil size={14}/></button>
    <button aria-label={'Удалить запись времени '+id} disabled={busy||!!entry&&!mayEdit(entry)} onClick={()=>{if(entry)remove(entry);else {setDrafts(old=>{const next={...old};delete next[id];return next;});setEditing(null);}}}><Trash2 size={14}/></button>
   </>}</article>;
  })}{!records.length&&<p className="muted">Пока нет записей времени.</p>}</div>
  {current.next&&<button disabled={loading||busy} onClick={()=>{setLoading(true);void client.readTask(task,current.next!).then(next=>setPage({...next,entries:[...current.entries,...next.entries]})).catch(e=>setError(e.message)).finally(()=>setLoading(false));}}>Показать больше записей</button>}
  <button className="work-time-add" disabled={busy} onClick={add}><Plus size={14}/>Добавить время</button>
  {removed.length>0&&<p>Удалено записей: {removed.length}. <button disabled={busy||buffer.length>0} onClick={()=>void restore()}>Вернуть удалённые</button></p>}
  {error&&<p role="alert" className="field-value-error">{error}</p>}</div>
  <div className="work-time-journal-footer"><button type="button" disabled={busy} onClick={close}>Отмена</button><button type="button" className="primary" disabled={busy} onClick={()=>void save()}>Сохранить журнал</button>{snapshot.pending&&<button disabled={snapshot.busy} onClick={()=>void retry()}>Повторить неподтверждённое действие</button>}</div>
 </>;
}
