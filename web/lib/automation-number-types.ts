import {z} from 'zod';
import type {AutomationSnapshot,AutomationCondition} from './automation-types';
import type {CustomField} from './work-types';
export const automationNumberOperators=['is','not','less','greater','less-equal','greater-equal','empty','not-empty'] as const;
export const automationNumberOperandSchema=z.object({kind:z.enum(['literal','field']),value:z.number().finite().optional(),field:z.string().max(200).optional()}).strict();
export const automationNumberComparisonSchema=z.object({left:automationNumberOperandSchema.optional(),right:automationNumberOperandSchema.optional()}).strict();
export type AutomationNumberOperand=z.infer<typeof automationNumberOperandSchema>;
export type AutomationNumberComparison=z.infer<typeof automationNumberComparisonSchema>;
export const numericAutomationField=(f:CustomField)=>f.type==='number'||f.type==='formula'&&f.formula?.resultType==='number';
export function numberComparisonIssues(comparison:AutomationNumberComparison|undefined,operator:string){
 const errors:string[]=[],unary=['empty','not-empty'].includes(operator);
 if(!(automationNumberOperators as readonly string[]).includes(operator))errors.push('Выберите оператор числового сравнения.');
 for(const [name,value] of [['Первое',comparison?.left],...(!unary?[['Второе',comparison?.right]]:[])] as [string,AutomationNumberOperand|undefined][]){
  if(!value||value.kind==='literal'&&value.value===undefined||value.kind==='field'&&!value.field)errors.push(name+' значение числового условия не задано.');
  else if(value.kind==='literal'&&value.field!==undefined||value.kind==='field'&&(value.value!==undefined||!/^custom:[A-Za-z0-9._-]{1,180}$/.test(value.field!)))errors.push('Выберите один источник числового значения.');
 }
 if(unary&&comparison?.right!==undefined)errors.push('Для проверки пустого значения не нужна вторая величина.');
 return errors;
}
export function numberConditionFields(conditions:AutomationCondition[]){
 return [...new Set(conditions.flatMap(c=>c.field==='number'?[c.comparison?.left,c.comparison?.right].flatMap(v=>v?.kind==='field'&&v.field?[v.field]:[]):c.field.startsWith('custom:')?[c.field]:[]))];
}
function numberOperand(value:AutomationNumberOperand|undefined,s:AutomationSnapshot):number|null{
 if(!value)throw Error('Числовое условие не настроено.');
 if(value.kind==='literal'){if(value.value===undefined)throw Error('Числовое значение не задано.');return value.value;}
 if(!value.field)throw Error('Поле числового условия не выбрано.');
 if(s.formulaErrors?.[value.field.slice(7)])throw Error('Не удалось вычислить поле числового условия.');
 const raw=s.values[value.field];if(raw===undefined||raw===null)return null;
 if(typeof raw!=='number'||!Number.isFinite(raw))throw Error('Поле числового условия содержит неверное значение.');
 return raw;
}
export function matchAutomationNumber(c:AutomationCondition,s:AutomationSnapshot){
 const left=numberOperand(c.comparison?.left,s);
 if(c.operator==='empty')return left===null;if(c.operator==='not-empty')return left!==null;
 const right=numberOperand(c.comparison?.right,s);if(left===null||right===null)return false;
 switch(c.operator){case 'is':return left===right;case 'not':return left!==right;case 'less':return left<right;case 'greater':return left>right;case 'less-equal':return left<=right;case 'greater-equal':return left>=right;default:throw Error('Неверный оператор числового условия.');}
}
