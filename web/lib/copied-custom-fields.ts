import type {CustomField} from './work-types';
import {formulaClosure,remapFormula} from './field-formula';
import {normalizeFieldNotifications} from './custom-field-notifications';
// Shared definitions keep their identity and current settings. Their formula
// inputs must keep identity too, otherwise a copied formula reads ghost values.
export function copiedCustomFields(source:CustomField[],definitions:CustomField[],author:string,implicitShared=false,newId:()=>string=()=>crypto.randomUUID()){
 const canonical=new Map(definitions.map(f=>[f.id,f])),preserved=new Set<string>(),extra=new Map<string,CustomField>();
 for(const field of source)if(field.type==='custom_id'||field.library===true||implicitShared&&field.library!==false){
  const current=canonical.get(field.id);if(!current||current.type!==field.type)throw Error('Общее поле «'+field.name+'» недоступно. Обновите исходный проект или шаблон.');
  for(const input of formulaClosure(current,definitions)){preserved.add(input.id);if(!source.some(f=>f.id===input.id))extra.set(input.id,input);}
 }
 const all=[...source,...extra.values()];if(all.length>150)throw Error('Для полей и входных значений формул недостаточно свободных колонок.');
 const mapping=new Map(all.map(f=>[f.id,preserved.has(f.id)?f.id:newId()]));
 const fields=all.map(f=>preserved.has(f.id)?canonical.get(f.id)!:normalizeFieldNotifications(remapFormula({...f,id:mapping.get(f.id)!,library:false,creator:author,version:1},mapping)));
 return {fields,mapping,created:fields.filter(f=>!preserved.has(f.id))};
}
