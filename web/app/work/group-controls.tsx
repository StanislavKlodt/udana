'use client';
import {Pick} from './ui';
import type {ViewSettings} from '@/lib/view-settings';
import type {CustomField} from '@/lib/work-types';
export const groupFields:[string,string][]=[['due','Срок выполнения'],['sections','Разделы'],['start','Дата начала'],['author','Кем создано'],['created','Создано'],['updated','Последнее изменение'],['completed','Выполнено'],['project','Проект'],['assignee','Исполнитель'],['priority','Приоритет'],['status','Статус выполнения'],['none','Без группировки']];
export function GroupControls({settings:s,update,fields=[]}:{settings:ViewSettings;update:(p:Partial<ViewSettings>)=>void;fields?:CustomField[]}){
 const choices:[string,string][]=[...groupFields.filter(([id])=>id!=='none'),...fields.filter(f=>f.type!=='timer').map(f=>['custom:'+f.id,f.name] as [string,string]),['none','Без группировки']];
 return <><Pick label="Группировка" value={s.group} items={choices} onChange={v=>update({group:v as ViewSettings['group'],subgroup:v===s.subgroup?'none':s.subgroup})}/>{s.group!=='none'&&<>
 <label>Порядок групп<Pick label="Порядок групп" value={s.groupDirection} items={[["asc","По возрастанию"],["desc","По убыванию"]]} onChange={v=>update({groupDirection:v as 'asc'|'desc'})}/></label>
 <label>Вложенная группировка<Pick label="Вложенная группировка" value={s.subgroup} items={choices.filter(([id])=>id!==s.group)} onChange={v=>update({subgroup:v as ViewSettings['subgroup']})}/></label>
 {s.subgroup!=='none'&&<label>Порядок вложенных групп<Pick label="Порядок вложенных групп" value={s.subgroupDirection} items={[["asc","По возрастанию"],["desc","По убыванию"]]} onChange={v=>update({subgroupDirection:v as 'asc'|'desc'})}/></label>}
 <label className="density-option"><input type="checkbox" checked={s.showEmptyGroups} onChange={e=>update({showEmptyGroups:e.target.checked})}/>Показывать пустые группы</label></>}</>;
}
