'use client';
import {availableFields} from '@/lib/custom-field-values';
import type {WorkData} from '@/lib/work-types';
import type {SearchRequest} from '@/lib/search-schema';
import {Pick} from './ui';
import {FilterRules} from './filter-rules';
export function SearchMulti({label,items,value,change}:{label:string;items:[string,string][];value:string[];change:(v:string[])=>void}){return <details className="search-multi"><summary>{label}{value.length>0&&<span> · {value.length}</span>}</summary><div>{items.map(([id,name])=><label key={id}><input type="checkbox" checked={value.includes(id)} onChange={e=>change(e.target.checked?[...value,id]:value.filter(v=>v!==id))}/>{name}</label>)}{!items.length&&<p className="muted">Нет доступных вариантов</p>}</div></details>;}
export function SearchFilters({data,value:s,update}:{data:WorkData;value:SearchRequest;update:(p:Partial<SearchRequest>)=>void}){
 const people=data.members.map(m=>[m.id,m.name] as [string,string]),projects=data.projects.map(p=>[p.id,p.name] as [string,string]),tags=[...new Set(data.tasks.flatMap(t=>t.tags.split(',').map(v=>v.trim()).filter(Boolean)))];
 const fields=availableFields(data);
 const memberPick=(label:string,key:'locationOwner'|'assignedBy'|'commentedBy'|'likedBy')=><label>{label}<Pick label={label} value={s[key]} items={[["all","Любой сотрудник"],...people]} onChange={v=>update({[key]:v})}/></label>;
 return <div className="search-filter-form">
 <label>Статус<Pick label="Статус в поиске" value={s.status} items={[["all","Все задачи"],["open","Незавершённые"],["done","Завершённые"]]} onChange={v=>update({status:v as SearchRequest['status']})}/></label>
 <fieldset><legend>Тип задачи · включать</legend><label><input type="checkbox" checked={s.includeSubtasks} onChange={e=>update({includeSubtasks:e.target.checked})}/>Подзадачи</label>{[['default_task','Обычные задачи'],['milestone','Вехи'],['approval','Согласования']].map(([id,name])=><label key={id}><input type="checkbox" checked={s.kinds.includes(id as 'default_task')} onChange={e=>update({kinds:e.target.checked?[...s.kinds,id as 'default_task']:s.kinds.filter(k=>k!==id)})}/>{name}</label>)}</fieldset>
 <label>Область поиска<Pick label="Условие проектов" value={s.locationMode} items={[["any","В любом из выбранных проектов"],["all","Во всех выбранных проектах"],["exclude","Не в выбранных проектах"],["none","Без проекта"]]} onChange={v=>update({locationMode:v as SearchRequest['locationMode']})}/></label>
 {s.locationMode!=='none'&&<SearchMulti label="Выбрать проекты" items={projects} value={s.locationIds} change={locationIds=>update({locationIds,project:'all'})}/>}
 {memberPick('В проектах, за которые отвечает','locationOwner')}
 <SearchMulti label="В проектах со всеми участниками" items={people} value={s.locationMembers} change={locationMembers=>update({locationMembers})}/>
 <SearchMulti label="В портфелях" items={data.portfolios.map(p=>[p.id,p.name])} value={s.portfolioIds} change={portfolioIds=>update({portfolioIds})}/>
 <SearchMulti label="Кому назначено · любой из выбранных" items={[["none","Без исполнителя"],...people]} value={s.assignees} change={assignees=>update({assignees,owner:'all'})}/>
 <SearchMulti label="Участники · все выбранные" items={people} value={s.collaborators} change={collaborators=>update({collaborators,collaborator:'all'})}/>
 {memberPick('Кем назначено','assignedBy')}{memberPick('С комментариями от','commentedBy')}{memberPick('Понравилось сотруднику','likedBy')}
 <label>Вложения<Pick label="Наличие вложений" value={s.attachments} items={[["all","С вложениями и без"],["yes","С вложениями"],["no","Без вложений"]]} onChange={v=>update({attachments:v as SearchRequest['attachments']})}/></label>
 <label>Зависимые элементы<Pick label="Зависимые элементы" value={s.dependency} items={[["all","Любые"],["blocked","Зависит от другой задачи"],["blocking","Блокирует другую задачу"],["none","Без зависимостей"]]} onChange={v=>update({dependency:v as SearchRequest['dependency'],dependencyTask:'all'})}/></label>
 {['blocked','blocking'].includes(s.dependency)&&<label>Связанная задача<Pick label="Связанная задача" value={s.dependencyTask} items={[["all","Любая задача"],...data.tasks.filter(t=>!t.deleted).map(t=>[t.id,t.title||'Без названия'] as [string,string])]} onChange={v=>update({dependencyTask:v})}/></label>}
 <FilterRules rules={s.rules} onChange={rules=>update({rules})} members={data.members} tags={tags} fields={fields}/>
 <h4>Настраиваемые поля</h4>{!fields.length&&<p className="muted">В проектах пока нет настраиваемых полей.</p>}
 {s.customRules.map((r,i)=>{const field=fields.find(f=>f.id===r.field),set=(patch:Partial<typeof r>)=>update({customRules:s.customRules.map((v,n)=>n===i?{...v,...patch}:v)});return <div className="filter-rule" key={i}><div className="filter-rule-heading"><strong>{field?.name||'Поле '+r.field}</strong><button aria-label={'Удалить условие поля '+(i+1)} onClick={()=>update({customRules:s.customRules.filter((_,n)=>n!==i)})}>×</button></div><Pick label={'Условие поля '+(i+1)} value={r.operator} items={[["is","Равно"],["not","Не равно"],...(field?.type==='people'?[]:[["contains","Содержит"] as [string,string]]),["empty","Пусто"],["not-empty","Не пусто"]]} onChange={v=>set({operator:v as typeof r.operator})}/>{!['empty','not-empty'].includes(r.operator)&&(field?.type==='people'?<Pick label={'Значение поля '+(i+1)} value={r.value||'any'} items={[["any","Любой участник"],...people]} onChange={value=>set({value:value==='any'?'':value})}/>:field?.options.length?<Pick label={'Значение поля '+(i+1)} value={r.value} items={[["","Выберите значение"],...field.options.map(o=>[o.id,o.name] as [string,string])]} onChange={value=>set({value})}/>:<input aria-label={'Значение поля '+(i+1)} type={field?.type==='number'?'number':'text'} value={r.value} onChange={e=>set({value:e.target.value})}/>)}</div>;})}
 {fields.length>0&&s.customRules.length<12&&<Pick label="Добавить условие поля" value="add" items={[["add","+ Добавить поле"],...fields.map(f=>[f.id,f.name] as [string,string])]} onChange={v=>{if(v!=='add')update({customRules:[...s.customRules,{field:v,operator:'is',value:''}]});}}/>}
 </div>;
}
