import {Temporal} from '@js-temporal/polyfill';
import type {CustomField,Task,WorkData} from './work-types';
export type FieldFormula={expression:string;bindings:Record<string,string>;timeZone:string;resultType:'number'|'date'};
type Node={kind:'number';value:number}|{kind:'ref';id:string}|{kind:'today'}|{kind:'call';name:string;args:Node[]}|{kind:'binary';op:string;left:Node;right:Node}|{kind:'unary';op:string;value:Node};
const aliases:Record<string,string>={'Due date':'$due','Срок выполнения':'$due','Start date':'$start','Дата начала':'$start','Created on':'$created','Created at':'$created','Создано':'$created','Completed on':'$completed','Completed at':'$completed','Выполнено':'$completed'};
export const formulaInputs=[['$due','Срок выполнения'],['$start','Дата начала'],['$created','Создано'],['$completed','Выполнено']] as const;
export const formulaFunctions=['Add','Subtract','Multiply','Divide','DateAdd','DateSubtract','Rollup'] as const;
export const numericField=(f:CustomField)=>f.type==='number'||f.type==='formula'&&f.formula?.resultType==='number';
export const dateField=(f:CustomField)=>f.type==='date'||f.type==='formula'&&f.formula?.resultType==='date';
export function compileFormula(expression:string,fields:CustomField[],previous:Record<string,string>={}){
 if(!expression.trim()||expression.length>2000)throw Error('Введите формулу длиной до 2000 символов.');
 const tokens=expression.match(/\[[^\]\r\n]+\]|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z]+|[+\-*/(),]|\S/g)||[];
 if(tokens.length>256)throw Error('Формула слишком сложная.');
 let index=0,depth=0;const bindings:Record<string,string>={};const map=new Map(fields.map(f=>[f.id,f]));
 const reference=(name:string)=>{const candidates=fields.filter(f=>f.name===name);const id=(Object.hasOwn(previous,name)?previous[name]:'')||(Object.hasOwn(aliases,name)?aliases[name]:'')||(name.startsWith('$')?name:map.has(name)?name:candidates.length===1?candidates[0].id:'');if(!id||!map.has(id)&&!formulaInputs.some(([key])=>key===id))throw Error('Поле «'+name+'» не найдено или название неоднозначно.');Object.defineProperty(bindings,name,{value:id,enumerable:true,configurable:true,writable:true});return {kind:'ref',id} as Node;};
 const atom=():Node=>{if(++depth>32)throw Error('Слишком много вложенных скобок.');try{
  const token=tokens[index++];if(!token)throw Error('Формула не закончена.');
  if(token==='+'||token==='-')return {kind:'unary',op:token,value:atom()};
  if(token==='('){const node=binary(0);if(tokens[index++]!==')')throw Error('Закройте скобку.');return node;}
  if(token.startsWith('['))return reference(token.slice(1,-1));
  if(/^\d|^\.\d/.test(token)){const value=Number(token);if(!Number.isFinite(value))throw Error('Число выходит за допустимый диапазон.');return {kind:'number',value};}
  if(token==='Today'){if(tokens[index]==='('){index++;if(tokens[index++]!==')')throw Error('Today не принимает аргументы.');}return {kind:'today'};}
  if(!(formulaFunctions as readonly string[]).includes(token)||tokens[index++]!=='(')throw Error('Неизвестная функция или символ: '+token);
  const args:Node[]=[];if(tokens[index]!==')'){args.push(binary(0));while(tokens[index]===','){index++;args.push(binary(0));}}
  if(tokens[index++]!==')')throw Error('Закройте скобку функции.');if(args.length!==(token==='Rollup'?1:2))throw Error('Проверьте число аргументов '+token+'.');return {kind:'call',name:token,args};
 }finally{depth--;}};
 const binary=(min:number):Node=>{let left=atom();while(index<tokens.length){const op=tokens[index],power=op==='+'||op==='-'?1:op==='*'||op==='/'?2:0;if(!power||power<min)break;index++;left={kind:'binary',op,left,right:binary(power+1)};}return left;};
 const ast=binary(0);if(index!==tokens.length)throw Error('Лишний символ: '+tokens[index]);
 const kind=(n:Node):'number'|'date'=>{
  if(n.kind==='number')return 'number';if(n.kind==='today')return 'date';
  if(n.kind==='ref'){if(n.id.startsWith('$'))return 'date';const f=map.get(n.id)!;if(numericField(f))return 'number';if(dateField(f))return 'date';throw Error('Формула использует только числа, даты и другие формулы.');}
  if(n.kind==='unary'){if(kind(n.value)!=='number')throw Error('Знак числа нельзя применить к дате.');return 'number';}
  if(n.kind==='call'&&n.name==='Rollup'){if(n.args[0].kind!=='ref'||n.args[0].id.startsWith('$')||kind(n.args[0])!=='number')throw Error('Rollup принимает числовое поле подзадач.');return 'number';}
  const left=kind(n.kind==='binary'?n.left:n.args[0]),right=kind(n.kind==='binary'?n.right:n.args[1]);
  if(n.kind==='call'&&(n.name==='DateAdd'||n.name==='DateSubtract')){if(left!=='date'||right!=='number')throw Error(n.name+' принимает дату и число дней.');return 'date';}
  const op=n.kind==='binary'?n.op:{Add:'+',Subtract:'-',Multiply:'*',Divide:'/'}[n.name];
  if(left==='date'&&right==='date'&&op==='-')return 'number';if(left!=='number'||right!=='number')throw Error('Даты можно только вычитать друг из друга или использовать в DateAdd/DateSubtract.');return 'number';
 };
 return {ast,bindings,resultType:kind(ast),references:[...new Set(Object.values(bindings).filter(id=>!id.startsWith('$')))]};
}
export function normalizeFormula(field:CustomField,fields:CustomField[]){
 if(field.type!=='formula')return field;if(!field.formula)throw Error('Введите формулу.');
 try{new Intl.DateTimeFormat('en-US',{timeZone:field.formula.timeZone}).format();}catch{throw Error('Выберите корректный часовой пояс формулы.');}
 const compiled=compileFormula(field.formula.expression,fields,field.formula.bindings);
 return {...field,readOnly:true,formula:{...field.formula,bindings:compiled.bindings,resultType:compiled.resultType}};
}
export function validateFormulaGraph(fields:CustomField[]){
 const map=new Map(fields.map(f=>[f.id,f])),cache=new Map<string,number>(),visiting=new Set<string>();
 const visit=(id:string):number=>{if(cache.has(id))return cache.get(id)!;if(visiting.has(id))throw Error('Формула не может зависеть от самой себя.');const f=map.get(id);if(!f)throw Error('Входное поле формулы не найдено.');if(f.type!=='formula'||!f.formula)return 0;
  visiting.add(id);const c=compileFormula(f.formula.expression,fields,f.formula.bindings);if(c.resultType!==f.formula.resultType)throw Error('Тип результата формулы изменился. Проверьте зависимые поля.');
  const formulas=c.references.filter(id=>map.get(id)?.type==='formula');if(formulas.length>10)throw Error('Можно использовать до 10 других формул.');
  if(f.library&&c.references.some(id=>!map.get(id)?.library))throw Error('Общая формула может использовать только общие поля библиотеки.');
  const level=1+Math.max(0,...c.references.map(visit));if(level>3)throw Error('Поддерживаются две вложенные ступени формул.');visiting.delete(id);cache.set(id,level);return level;
 };
 fields.forEach(f=>visit(f.id));
}
export function formulaClosure(field:CustomField,fields:CustomField[]){
 const map=new Map(fields.map(f=>[f.id,f])),found=new Set<string>(),result:CustomField[]=[];
 const add=(f:CustomField)=>{if(found.has(f.id))return;found.add(f.id);if(f.formula)for(const id of compileFormula(f.formula.expression,fields,f.formula.bindings).references){const input=map.get(id);if(!input)throw Error('Входное поле формулы не найдено.');add(input);}result.push(f);};add(field);return result;
}
export function remapFormula(field:CustomField,ids:Map<string,string>):CustomField{return field.formula?{...field,formula:{...field.formula,bindings:Object.fromEntries(Object.entries(field.formula.bindings).map(([name,id])=>[name,ids.get(id)||id]))}}:field;}
type Value={type:'number'|'date';value:number|null};
export function applyFormulaValues(data:WorkData,now=Date.now()):WorkData{
 const fields=[...new Map([...Object.values(data.projectFields||{}).flat(),...(data.fieldLibrary||[])].map(f=>[f.id,f])).values()];
 const formulas=fields.filter(f=>f.type==='formula'&&f.formula);if(!formulas.length)return data;
 const compiled=new Map<string,ReturnType<typeof compileFormula>>(),compileErrors=new Map<string,string>();for(const f of formulas){try{compiled.set(f.id,compileFormula(f.formula!.expression,fields,f.formula!.bindings));}catch(e){compileErrors.set(f.id,(e as Error).message);}}
 const taskMap=new Map(data.tasks.filter(t=>!t.deleted).map(t=>[t.id,t])),children=new Map<string,Task[]>();for(const t of taskMap.values())if(t.parent_id){const list=children.get(t.parent_id)||[];list.push(t);children.set(t.parent_id,list);}
 const fieldMap=new Map(fields.map(f=>[f.id,f])),memo=new Map<string,Value>(),running=new Set<string>();let budget=200000;
 const raw=(task:Task,id:string):Value=>{
  if(id.startsWith('$')){const d=data.taskDetails?.[task.id];const value=id==='$due'?d?.dueAt||task.due:id==='$start'?d?.startAt||d?.start:id==='$created'?task.created:d?.completedAt;return {type:'date',value:value&&Number.isFinite(Date.parse(value))?Date.parse(value):null};}
  const f=fieldMap.get(id);if(!f)throw Error('Входное поле удалено.');if(f.formula&&f.type==='formula')return calculate(task,f);
  const value=data.taskDetails?.[task.id]?.customValues?.[id];return {type:dateField(f)?'date':'number',value:dateField(f)?typeof value==='string'&&Number.isFinite(Date.parse(value))?Date.parse(value):null:typeof value==='number'&&Number.isFinite(value)?value:null};
 };
 const evalNode=(n:Node,t:Task,f:CustomField):Value=>{if(--budget<0)throw Error('Превышен предел расчёта формул.');if(n.kind==='number')return {type:'number',value:n.value};if(n.kind==='ref')return raw(t,n.id);if(n.kind==='today')return {type:'date',value:Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(f.formula!.timeZone).startOfDay().epochMilliseconds};
  if(n.kind==='unary'){const v=evalNode(n.value,t,f);return {...v,value:v.value===null?null:n.op==='-'?-v.value:v.value};}
  if(n.kind==='call'&&n.name==='Rollup'){let total=0;const seen=new Set([t.id]),queue=[...(children.get(t.id)||[])];while(queue.length){const child=queue.pop()!;if(seen.has(child.id))throw Error('Обнаружен цикл подзадач.');seen.add(child.id);total+=raw(child,(n.args[0] as {id:string}).id).value||0;queue.push(...(children.get(child.id)||[]));if(--budget<0)throw Error('Превышен предел расчёта формул.');}if(!Number.isFinite(total))throw Error('Результат вне числового диапазона.');return {type:'number',value:total};}
  const a=evalNode(n.kind==='binary'?n.left:n.args[0],t,f),b=evalNode(n.kind==='binary'?n.right:n.args[1],t,f),date=n.kind==='call'&&(n.name==='DateAdd'||n.name==='DateSubtract');
  if(a.value===null||b.value===null)return {type:date?'date':'number',value:null};
  const op=n.kind==='binary'?n.op:{Add:'+',Subtract:'-',Multiply:'*',Divide:'/',DateAdd:'+',DateSubtract:'-'}[n.name];if(op==='/'&&b.value===0)throw Error('Деление на ноль.');
  const right=date?b.value*86400000:b.value;let value=op==='+'?a.value+right:op==='-'?a.value-right:op==='*'?a.value*right:a.value/right;if(a.type==='date'&&b.type==='date')value/=86400000;
  if(!Number.isFinite(value)||date&&Math.abs(value)>8640000000000000)throw Error('Результат вне допустимого диапазона.');return {type:date?'date':'number',value};
 };
 const calculate=(t:Task,f:CustomField):Value=>{const key=t.id+'\0'+f.id;if(memo.has(key))return memo.get(key)!;if(running.has(key))throw Error('Цикл вычисления формулы.');if(compileErrors.has(f.id))throw Error(compileErrors.get(f.id));running.add(key);try{const v=evalNode(compiled.get(f.id)!.ast,t,f);memo.set(key,v);return v;}finally{running.delete(key);}};
 const details={...data.taskDetails};const linked=new Map<string,Set<string>>();for(const l of data.links){const set=linked.get(l.task_id)||new Set<string>();for(const f of data.projectFields?.[l.project_id]||[])set.add(f.id);linked.set(l.task_id,set);}
 for(const t of taskMap.values()){const own=formulas.filter(f=>linked.get(t.id)?.has(f.id));if(!own.length)continue;const old=details[t.id]||{start:null,kind:'task',collaborators:[],completedAt:null,attachments:[]},values={...old.customValues},errors:Record<string,string>={};for(const f of own){try{const v=calculate(t,f);values[f.id]=v.value===null?null:v.type==='date'?new Date(v.value).toISOString():v.value;}catch(e){values[f.id]=null;errors[f.id]=(e as Error).message;}}details[t.id]={...old,customValues:values,formulaErrors:errors};}
 return {...data,taskDetails:details};
}
