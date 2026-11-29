'use client';
import {ArrowUp,ArrowDown} from 'lucide-react';
import type {ViewSettings} from '@/lib/view-settings';
import type {CustomField} from '@/lib/work-types';
import {taskColumns,columnLabel,moveColumn} from '@/lib/task-columns';
export function ViewColumns({settings:s,update,fields}:{settings:ViewSettings;update:(p:Partial<ViewSettings>)=>void;fields:CustomField[]}){
 const available:[string,string][]=[...taskColumns,...fields.map(f=>['custom:'+f.id,f.name] as [string,string])];
 const choices=[...s.columns.map(id=>[id,columnLabel(id,fields)] as [string,string]),...available.filter(([id])=>!s.columns.includes(id))];
 return <><h4>Столбцы и порядок</h4>{choices.map(([id,label])=>{const position=s.columns.indexOf(id);return <div className="view-column-choice" key={id}><label className="density-option"><input type="checkbox" checked={position>=0} onChange={e=>update({columns:e.target.checked?[...s.columns,id]:s.columns.filter(c=>c!==id)})}/>{label}</label>{position>=0&&<span><button aria-label={'Переместить столбец '+label+' левее'} disabled={position===0} onClick={()=>update({columns:moveColumn(s.columns,id,-1)})}><ArrowUp size={13}/></button><button aria-label={'Переместить столбец '+label+' правее'} disabled={position===s.columns.length-1} onClick={()=>update({columns:moveColumn(s.columns,id,1)})}><ArrowDown size={13}/></button></span>}</div>;})}<button className="subtle-button" onClick={()=>update({columnWidths:{}})}>Сбросить ширину столбцов</button></>;
}
