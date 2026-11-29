'use client';
import type {AutomationTrigger} from '@/lib/automation-types';
export function AutomationClockControls({trigger:t,change}:{trigger:AutomationTrigger;change:(t:AutomationTrigger)=>void}){
 const after=t.type==='overdue'||t.type==='start-passed',start=t.type.startsWith('start'),suffix=after?'после':'до';
 const presets=[...(!after?[{value:'0:day',label:start?'Дата начала — сегодня':'Срок исполнения — сегодня'}]:[]),{value:'1:day',label:`1 день ${suffix}`},{value:'3:day',label:`3 дня ${suffix}`},{value:'1:week',label:`1 неделя ${suffix}`}];
 const preset=presets.find(p=>p.value===`${t.offset}:${t.unit}`)?.value;
 const custom=t.periodMode==='custom'||!preset;
 return <><label>Когда запускать<select aria-label="Когда запускать" value={custom?'custom':preset} onChange={e=>{const v=e.target.value;if(v==='custom'){change({...t,periodMode:'custom',offset:t.offset??(after?1:0),unit:t.unit||'day'});return;}const [offset,unit]=v.split(':');change({...t,periodMode:'preset',offset:Number(offset),unit:unit as AutomationTrigger['unit']});}}>{presets.map(p=><option key={p.value} value={p.value}>{p.label}</option>)}<option value="custom">Другое</option></select></label>
 {custom&&<><label>Период<input aria-label="Период" type="number" min={after?1:0} max={100000} value={t.offset??''} onChange={e=>change({...t,offset:e.target.value===''?undefined:Number(e.target.value)})}/></label><label>Единица периода<select aria-label="Единица периода" value={t.unit||''} onChange={e=>change({...t,unit:e.target.value as AutomationTrigger['unit']})}><option value="">Выберите…</option><option value="minute">Минуты</option><option value="hour">Часы</option><option value="day">Дни</option><option value="week">Недели</option></select></label></>}
 <p className="automation-note">Дни и недели отсчитываются от календарной даты в часовом поясе правила. Минуты и часы учитывают время задачи. Применяется к незавершённым задачам; прежние сроки при включении правила не обрабатываются.</p></>;
}
