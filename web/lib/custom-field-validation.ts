import type {CustomField,CustomValue} from './work-types';
import type {Query} from './postgres-adapter';
import {readFieldState} from './custom-fields';
import {WorkError} from './work-server';

export function validCustomValue(field:CustomField,value:CustomValue,previous?:CustomValue){
 if(field.readOnly||field.type==='timer'||field.type==='custom_id'||field.timeKind)return false;
 if(value===null)return true;
 if(field.type==='enum')return typeof value==='string'&&field.options.some(o=>o.id===value&&(o.enabled!==false||previous===value));
 if(field.type==='multi_enum')return Array.isArray(value)&&new Set(value).size===value.length&&value.every(v=>field.options.some(o=>o.id===v&&(o.enabled!==false||Array.isArray(previous)&&previous.includes(v))));
 if(field.type==='people')return Array.isArray(value)&&value.length<=20&&new Set(value).size===value.length&&value.every(v=>typeof v==='string'&&v.length>0&&v.length<=200);
 if(field.type==='number')return typeof value==='number'&&Number.isFinite(value);
 if(field.type==='date')return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!isNaN(Date.parse(value))&&new Date(value+'T12:00:00Z').toISOString().slice(0,10)===value;
 return typeof value==='string';
}

export async function validateCustomValues(query:Query,values:Record<string,CustomValue>,previous:Record<string,CustomValue>={}){
 await query('SELECT pg_advisory_xact_lock_shared(73526505)',[]);
 const sources=(await query("SELECT object_id,payload FROM work.asana_sources WHERE kind='project'",[])).rows as {object_id:string;payload:string}[];
 const settings=(await query("SELECT key,value FROM work.auth_settings WHERE key LIKE 'project-fields:%' OR key LIKE 'field-definition:%'",[])).rows as {key:string;value:string}[];
 const state=readFieldState(sources,settings),attached=new Set(Object.values(state.projectFields).flat().map(f=>f.id));
 const fields=new Map(state.fieldDefinitions.map(f=>[f.id,f]));
 const people=[...new Set(Object.entries(values).flatMap(([key,value])=>fields.get(key)?.type==='people'&&Array.isArray(value)?value:[]))];
 const memberIds=new Set(people.length?(await query('SELECT id FROM work.members WHERE id=ANY($1::text[])',[people])).rows.map(r=>String(r.id)):[]);
 for(const [key,value] of Object.entries(values)){
  const field=fields.get(key);
  if(!attached.has(key)&&!Object.hasOwn(previous,key))throw new WorkError('Поле «'+(field?.name||key)+'» больше не добавлено в проект.');
  if(!field||!validCustomValue(field,value,previous[key]))throw new WorkError('Проверьте значение поля «'+(field?.name||key)+'»: оно недоступно или не соответствует типу поля.');
  if(field.type==='people'&&Array.isArray(value)&&value.some(id=>!memberIds.has(id)&&!(Array.isArray(previous[key])&&previous[key].includes(id))))throw new WorkError('Участник поля «'+field.name+'» не найден. Выберите человека из списка команды.');
 }
 return fields;
}
