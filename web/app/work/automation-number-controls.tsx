'use client';
import type {AutomationNumberComparison,AutomationNumberOperand} from '@/lib/automation-number-types';
import {numericAutomationField} from '@/lib/automation-number-types';
import type {CustomField} from '@/lib/work-types';
export function AutomationNumberControls({comparison,operator,fields,change}:{comparison:AutomationNumberComparison|undefined;operator:string|undefined;fields:CustomField[];change:(v:AutomationNumberComparison)=>void}){
 const choices=fields.filter(numericAutomationField);
 const edit=(key:'left'|'right',value:AutomationNumberOperand)=>change({...comparison,[key]:value});
 return <div className="automation-number-comparison">{(['left',...(!['empty','not-empty'].includes(operator||'')?['right']:[])] as ('left'|'right')[]).map(key=>{
  const label=key==='left'?'Первое значение':'Второе значение',value=comparison?.[key];
  return <fieldset key={key}><legend>{label}</legend><label>Источник значения<select aria-label={label+' · источник'} value={value?.kind||''} onChange={e=>{if(e.target.value)edit(key,{kind:e.target.value as 'literal'|'field'});}}><option value="">Выберите…</option><option value="field">Числовое поле или формула</option><option value="literal">Число</option></select></label>
   {value?.kind==='literal'&&<label>Число<input type="number" step="any" aria-label={label+' · число'} value={value.value??''} onChange={e=>edit(key,{kind:'literal',value:e.target.value===''?undefined:e.target.valueAsNumber})}/></label>}
   {value?.kind==='field'&&<label>Поле<select aria-label={label+' · поле'} value={value.field||''} onChange={e=>edit(key,{kind:'field',field:e.target.value||undefined})}><option value="">Выберите…</option>{value.field&&!choices.some(f=>'custom:'+f.id===value.field)&&<option value={value.field}>Недоступное поле</option>}{choices.map(f=><option key={f.id} value={'custom:'+f.id}>{f.name}{f.timeKind?' · минуты':f.type==='formula'?' · формула':''}</option>)}</select></label>}
  </fieldset>;
 })}</div>;
}
