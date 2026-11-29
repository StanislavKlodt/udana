'use client';
import {numericField,dateField} from '@/lib/field-formula';
import {X} from 'lucide-react';
import {Pick} from './ui';
import type {Member,CustomField} from '@/lib/work-types';
import type {FilterRule} from '@/lib/view-settings';
export const ruleFields:[string,string][]=[['start','Дата начала'],['due','Срок выполнения'],['author','Кем создано'],['created','Создано'],['updated','Последнее изменение'],['completed','Выполнено'],['kind','Тип задачи'],['tag','Теги'],['collaborator','Участники']];
const datePresets:[string,string][]=[['overdue','До сегодня'],['today','Сегодня'],['tomorrow','Завтра'],['week','На этой неделе'],['next-week','На следующей неделе'],['next-14','В следующие 14 дней'],['specific','Конкретная дата']];
export function FilterRules({rules,onChange,members,tags=[],fields=[]}:{rules:FilterRule[];onChange:(rules:FilterRule[])=>void;members:Member[];tags?:string[];fields?:CustomField[]}){
 const change=(i:number,patch:Partial<FilterRule>)=>onChange(rules.map((r,n)=>n===i?{...r,...patch}:r));
 const choices:[string,string][]=[...ruleFields,...fields.map(f=>['custom:'+f.id,f.name] as [string,string])];
 return <div className="advanced-filter-rules"><h4>Дополнительные фильтры</h4>{rules.map((r,i)=>{
  const custom=fields.find(f=>'custom:'+f.id===r.field),date=!r.field.startsWith('custom:')&&!['author','kind','tag','collaborator'].includes(r.field),range=['between','not-between'].includes(r.operator),empty=['empty','not-empty'].includes(r.operator),specific=/^\d{4}-/.test(r.value)||r.value==='specific';
  const enumField=custom&&['enum','multi_enum'].includes(custom.type),numeric=!!custom&&(numericField(custom)||custom.type==='timer'),customDate=!!custom&&dateField(custom);
  const customOperators:[string,string][]=[['is','Равно'],['not','Не равно'],['empty','Пусто'],['not-empty','Не пусто']];
  if(numeric||customDate)customOperators.push(['between','Между'],['not-between','Не между'],['before',numeric?'Меньше':'Раньше'],['after',numeric?'Больше':'Позже']);else if(custom&&!enumField&&custom.type!=='people')customOperators.push(['contains','Содержит'],['not-contains','Не содержит']);
  const customInput=(name:string,value:string,onChange:(v:string)=>void)=><input type={numeric?'number':customDate?'date':'text'} aria-label={name+' '+(i+1)} value={value} onInput={customDate?e=>onChange(e.currentTarget.value):undefined} onChange={customDate?undefined:e=>onChange(e.target.value)}/>;
  const customValues:[string,string][]=enumField?custom.options.map(o=>[o.id,o.name]):members.map(m=>[m.id,m.name]);
  const values:[string,string][]=r.field==='kind'?[['default_task','Задача'],['milestone','Веха'],['approval','Согласование']]:r.field==='tag'?tags.map(t=>[t,t]):members.map(m=>[m.id,m.name]);
  return <div className="filter-rule" key={i}><div className="filter-rule-heading"><Pick label={'Поле условия '+(i+1)} value={r.field} items={choices} onChange={v=>change(i,{field:v as FilterRule['field'],operator:'is',value:'',to:''})}/><button aria-label={'Удалить условие '+(i+1)} onClick={()=>onChange(rules.filter((_,n)=>n!==i))}><X size={14}/></button></div>
   <Pick label={'Условие '+(i+1)} value={r.operator} items={custom?customOperators:date?[['is','Равно'],['not','Не равно'],['empty','Пусто'],['not-empty','Не пусто'],['between','Между'],['not-between','Не между'],['before','Раньше'],['after','Позже']]:[['is','Равно'],['not','Не равно'],['empty','Пусто'],['not-empty','Не пусто']]} onChange={v=>change(i,{operator:v as FilterRule['operator'],...(date&&['between','not-between','before','after'].includes(v)&&!/^\d{4}-/.test(r.value)?{value:v==='before'||v==='after'?'specific':'',to:''}:{})})}/>
   {!empty&&custom&&(range?<div className="date-filter-range">{customInput('От',r.value,value=>change(i,{value}))}{customInput('До',r.to,to=>change(i,{to}))}</div>:enumField||custom.type==='people'?<Pick label={'Значение условия '+(i+1)} value={r.value||'any'} items={[["any","Любое значение"],...customValues]} onChange={v=>change(i,{value:v==='any'?'':v})}/>:customInput('Значение условия',r.value,value=>change(i,{value}))) }
   {!empty&&custom?.type==='timer'&&<small>Оставшееся рабочее время в минутах</small>}
   {!empty&&!custom&&(date?range?<div className="date-filter-range"><input type="date" aria-label={'Начало периода '+(i+1)} value={/^\d{4}-/.test(r.value)?r.value:''} onChange={e=>change(i,{value:e.target.value})}/><input type="date" aria-label={'Конец периода '+(i+1)} min={r.value||undefined} value={r.to} onChange={e=>change(i,{to:e.target.value})}/></div>:<><Pick label={'Дата условия '+(i+1)} value={specific?'specific':r.value||'any'} items={[["any","Любая дата"],...datePresets]} onChange={v=>change(i,{value:v==='any'?'':v})}/>{specific&&<input type="date" aria-label={'Конкретная дата '+(i+1)} value={r.value==='specific'?'':r.value} onChange={e=>change(i,{value:e.target.value})}/>}</>:<Pick label={'Значение условия '+(i+1)} value={r.value||'any'} items={[["any","Любое значение"],...values]} onChange={v=>change(i,{value:v==='any'?'':v})}/>)}
  </div>;
 })}{rules.length<12&&<Pick label="Добавить фильтр" value="add" items={[["add","+ Добавить фильтр"],...choices]} onChange={v=>{if(v!=='add')onChange([...rules,{field:v as FilterRule['field'],operator:'is',value:'',to:''}]);}}/>}</div>;
}
