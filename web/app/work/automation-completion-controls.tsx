'use client';
import type {AutomationTrigger} from '@/lib/automation-types';
import {newAutomationTrigger} from '@/lib/automation-catalog';

export function AutomationCompletionControls({trigger:t,change}:{trigger:AutomationTrigger;change:(t:AutomationTrigger)=>void}){
 if(!['completion-changed','subtasks-completed'].includes(t.type))return null;
 const subtasks=t.type==='subtasks-completed',legacy=subtasks&&t.subtaskMode!=='all-status';
 return <><label>Проверять статус<select aria-label="Проверять статус" value={subtasks?'subtasks':'task'} onChange={e=>change({...newAutomationTrigger(e.target.value==='subtasks'?'subtasks-completed':'completion-changed',t.id),...(typeof t.value==='boolean'?{value:t.value}:{})})}><option value="task">Задача</option><option value="subtasks">Все подзадачи</option></select></label>
 {legacy&&<label>Режим подзадач<select aria-label="Режим подзадач" value="completion" onChange={e=>{if(e.target.value==='all-status')change({...t,subtaskMode:'all-status'});}}><option value="completion">Все завершены / есть незавершённые</option><option value="all-status">Общий статус всех подзадач</option></select></label>}
 <label>Когда статус<select aria-label="Когда статус" value={typeof t.value==='boolean'?String(t.value):''} onChange={e=>change({...t,value:e.target.value===''?undefined:e.target.value==='true'})}><option value="">Статус изменился</option><option value="true">{legacy?'Все завершены':'Завершено'}</option><option value="false">{legacy?'Есть незавершённые':'Не завершено'}</option></select></label>
 {legacy&&<p className="automation-note">Правило проверяет переход между «все завершены» и «есть незавершённые». Режим «Общий статус всех подзадач» также учитывает переход к списку, где все незавершены.</p>}
 </>;
}
