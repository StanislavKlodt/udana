import {CsvError} from './csv-document';
import type {CsvMapping} from './csv-import-schema';
import type {CustomField,Member} from './work-types';
import {parseTrackedMinutes} from './time-tracking';
export function csvDate(text:string,order:'mdy'|'dmy'='mdy'){
 const s=text.trim();let date=s;
 const slash=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/),dot=s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
 if(slash||dot){const m=(slash||dot)!;const d=dot||order==='dmy'?m[1]:m[2],month=dot||order==='dmy'?m[2]:m[1];date=m[3]+'-'+month.padStart(2,'0')+'-'+d.padStart(2,'0');}
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||isNaN(Date.parse(date+'T12:00:00Z'))||new Date(date+'T12:00:00Z').toISOString().slice(0,10)!==date)throw new CsvError('Укажите настоящую дату: YYYY-MM-DD или '+(order==='mdy'?'MM/DD/YYYY':'DD/MM/YYYY')+'.');return date;
}
export function csvNumber(text:string){const s=text.trim();if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s)||!Number.isFinite(Number(s)))throw new CsvError('Укажите число с точкой в дробной части.');return Number(s);}
export function csvMember(text:string,members:Member[],aliases:Record<string,string|null>){
 const s=text.trim();if(Object.hasOwn(aliases,s))return aliases[s];
 const matches=members.filter(m=>m.id===s||m.email.toLowerCase()===s.toLowerCase()||m.name.toLowerCase()===s.toLowerCase());return matches.length===1?matches[0].id:undefined;
}
export function inferCsvMapping(headers:string[],rows:string[][],fields:CustomField[],order:'mdy'|'dmy'='mdy'):CsvMapping[]{
 const aliases:Record<string,CsvMapping['target']>={name:'title','task name':'title','название':'title','задача':'title',description:'description',notes:'description','описание':'description',section:'section','section/column':'section','раздел':'section',assignee:'assignee','assignee email':'assignee','исполнитель':'assignee',collaborators:'collaborators','участники':'collaborators','start date':'start','дата начала':'start','due date':'due','срок':'due','срок выполнения':'due','completed at':'completed','completed':'completed','завершена':'completed',type:'kind','тип':'kind','task id':'sourceId','work parent id':'parentId','parent task':'parent','родительская задача':'parent',dependents:'dependencies','blocked by (dependencies)':'dependencies','work dependencies':'dependencyIds','estimated time':'estimate','оценочное время':'estimate','actual time':'actual','фактическое время':'actual','work estimate state':'estimateState','work actual milliseconds':'actualMs'};
 aliases.tags='tags';aliases.теги='tags';aliases['work priority']='priority';aliases['work task type']='kind';aliases['work collaborators']='collaborators';aliases['work estimated time']='estimate';
 const ignored=new Set(['created at','last modified','projects','blocking (dependencies)']);const used=new Set<string>();
 return headers.map((header,column)=>{
  const key=header.toLowerCase(),values=rows.map(r=>r[column]).filter(v=>v.trim()),existing=fields.filter(f=>f.name===header||f.name+' ['+f.id+']'===header);
  let target=aliases[key];if(key==='assignee'&&headers.some(h=>h.toLowerCase()==='assignee email'))target='ignore';if(target&&target!=='ignore'){
   if(used.has(target))return {column,target:'ignore'};used.add(target);
   if(['start','due'].includes(target)&&values.some(v=>{try{csvDate(v,order);return false;}catch{return true;}}))return {column,target:'custom',newField:{name:header,type:'text'}};
   return {column,target};
  }
  if(existing.length===1){const f=existing[0];if(f.timeKind){const target=f.timeKind==='estimated'?'estimate':'actual';if(used.has(target))return {column,target:'ignore'};used.add(target);return {column,target};}if(f.readOnly||f.type==='timer')return {column,target:'ignore'};return {column,target:'custom',fieldId:f.id};}
  if(ignored.has(key))return {column,target:'ignore'};
  const numeric=values.length>0&&values.every(v=>{try{csvNumber(v);return true;}catch{return false;}}),date=values.length>0&&values.every(v=>{try{csvDate(v,order);return true;}catch{return false;}});
  return {column,target:'custom',newField:{name:header,type:numeric?'number':date?'date':'text'}};
 });
}
export function csvEstimated(text:string){return text.trim()?parseTrackedMinutes(text):null;}
