'use client';
import type {DraftAction} from '@/lib/automation-catalog';
import type {AutomationControlsContext} from './automation-controls';
export function AutomationTimerControls({action,ctx,change}:{action:DraftAction;ctx:AutomationControlsContext;change:(action:DraftAction)=>void}){
 if(action.type!=='timer')return null;
 const fields=ctx.fields.filter(f=>f.type==='timer'&&!f.readOnly),operation=action.operation||'start';
 return <><label>Поле таймера<select aria-label="Поле таймера" value={action.field||''} onChange={e=>change({...action,field:e.target.value})}><option value="">Выберите…</option>{fields.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label><label>Действие таймера<select aria-label="Действие таймера" value={operation} onChange={e=>change({...action,operation:e.target.value as 'start'|'pause'|'resume',duration:e.target.value==='start'?action.duration||3600000:undefined})}><option value="start">Задать длительность и запустить</option><option value="pause">Приостановить</option><option value="resume">Продолжить</option></select></label>{operation==='start'&&<label>Длительность рабочего времени, минут<input type="number" min="1" max="527040" aria-label="Длительность таймера, минут" value={action.duration===undefined?'':action.duration/60000} onChange={e=>change({...action,duration:Number(e.target.value)*60000})}/></label>}{!fields.length&&<p className="automation-note">Сначала добавьте в проект поле типа «Таймер».</p>}</>;
}
