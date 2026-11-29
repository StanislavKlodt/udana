import {z} from 'zod';
import {automationReferenceSchema} from './automation-variable-types';

const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>!isNaN(Date.parse(s))&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s,'Укажите корректную дату.');
export const automationDateBaseSchema=z.object({
 source:z.enum(['trigger','fixed','reference','target']),target:z.enum(['due','start','created']).optional(),date:day.optional(),reference:automationReferenceSchema.optional(),
 shift:z.object({amount:z.number().int().min(0).max(36500).optional(),unit:z.enum(['day','week','month','work-day']).optional(),relation:z.enum(['before','after']).optional()}).strict().optional(),
 time:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/,'Укажите время в формате ЧЧ:ММ.').nullable().optional(),
 workDayAdjustment:z.enum(['next','previous']).optional(),
}).strict();
export const automationDateSchema=automationDateBaseSchema.superRefine((v,c)=>{
 if(v.source==='fixed'&&!v.date)c.addIssue({code:'custom',path:['date'],message:'Укажите опорную дату.'});
 if(v.source==='target'&&!v.target)c.addIssue({code:'custom',path:['target'],message:'Выберите дату задачи действия.'});
 if(v.source!=='target'&&v.target!==undefined)c.addIssue({code:'custom',message:'Опора задачи действия относится только к её датам.'});
 if(v.source==='reference'&&!v.reference)c.addIssue({code:'custom',path:['reference'],message:'Выберите опорную переменную даты.'});
 if(v.source!=='fixed'&&v.date!==undefined||v.source!=='reference'&&v.reference!==undefined)c.addIssue({code:'custom',message:'Выберите один источник даты.'});
 if(v.shift&&(v.shift.amount===undefined||!v.shift.unit||!v.shift.relation))c.addIssue({code:'custom',path:['shift'],message:'Укажите число, единицу и направление сдвига.'});
 if(v.reference){const r=v.reference;
  if(!['default','raw'].includes(r.style)||!(r.source==='task'&&['start','due','created','custom'].includes(r.property)||r.source==='step'&&['start','due','created'].includes(r.property)||r.source==='run'&&r.property==='date'||r.source==='request'))c.addIssue({code:'custom',path:['reference'],message:'Для опорной даты нужна переменная даты.'});
  if(r.source==='task'&&(r.property==='custom'&&!r.field||r.property!=='custom'&&r.field!==undefined))c.addIssue({code:'custom',path:['reference'],message:'Выберите корректное поле даты.'});
 }
});
export const automationDateDraftSchema=automationDateBaseSchema.extend({
 date:z.string().max(10).optional(),time:z.string().max(5).nullable().optional(),
});
export const automationDateRangeSchema=z.object({due:automationDateSchema.nullable().optional(),start:automationDateSchema.nullable().optional()}).strict();
export const automationDateRangeDraftSchema=z.object({due:automationDateDraftSchema.nullable().optional(),start:automationDateDraftSchema.nullable().optional()}).strict();
export type AutomationDateInput=z.infer<typeof automationDateSchema>;
export type AutomationDateDraft=z.infer<typeof automationDateDraftSchema>;
export type AutomationDateRange=z.infer<typeof automationDateRangeSchema>;
export const defaultAutomationDate=():AutomationDateInput=>({source:'trigger'});
export function automationDateSummary(input:AutomationDateDraft|null|undefined,referenceLabel?:string){
 if(input===undefined)return 'Установить дату';if(input===null)return 'Убрать дату';
 const r=input.reference;
 const base=input.source==='fixed'?input.date||'Выберите дату':input.source==='trigger'?'дата запуска':input.source==='target'?({due:'срок выбранной задачи',start:'начало выбранной задачи',created:'создание выбранной задачи'}[input.target||'due']):referenceLabel||(r?.source==='task'?({start:'начало исходной задачи',due:'срок исходной задачи',created:'создание исходной задачи',custom:'поле даты'}[r.property as 'due']):r?.source==='step'?({start:'начало созданной задачи',due:'срок созданной задачи',created:'создание новой задачи'}[r.property as 'due']):r?.source==='request'?'дата из запроса':'дата запуска');
 const units={'day':'дн.','week':'нед.','month':'мес.','work-day':'раб. дн.'};
 const shifted=input.shift?`${input.shift.amount??'…'} ${units[input.shift.unit||'day']} ${input.shift.relation==='before'?'до':'после'} ${base}`:base;
 return shifted+(input.workDayAdjustment?' · '+(input.workDayAdjustment==='next'?'следующий рабочий день':'предыдущий рабочий день'):'')+(input.time?' · '+input.time:'');
}
export function automationStaticDateRangeIssue(range:AutomationDateRange){
 if(range.due===null&&range.start)return 'Нельзя одновременно убрать срок и задать начало задачи.';
 const {due,start}=range;
 if(due?.source==='fixed'&&start?.source==='fixed'&&!due.shift&&!start.shift&&!due.workDayAdjustment&&!start.workDayAdjustment&&due.date&&start.date){
  if(start.date>due.date)return 'Начало не может быть позже срока выполнения.';
  if(start.date===due.date&&start.time&&due.time&&start.time>due.time)return 'Время начала не может быть позже времени окончания.';
 }
 return null;
}


import type {AutomationDefinition} from './automation-types';
import type {CustomField} from './work-types';

export function automationDateInputs(action:{type:string;dates?:AutomationDateRange;dueSpec?:AutomationDateInput|null;startSpec?:AutomationDateInput|null}){
 return action.type==='date'?Object.values(action.dates||{}):action.type==='create-task'?[action.dueSpec,action.startSpec]:[];
}
export function automationActionNeedsVariables(action:AutomationDefinition['branches'][number]['actions'][number]){
 return !!action.bindings||automationDateInputs(action).some(input=>input?.source==='reference');
}
export function automationDateReferenceIssues(definition:AutomationDefinition,fields?:CustomField[]){
 const errors:string[]=[];
 for(const branch of definition.branches){const prior=new Map<string,typeof branch.actions[number]>();for(const action of branch.actions){for(const input of automationDateInputs(action)){
  if(input?.source==='target'&&(action.type!=='date'&&action.type!=='create-task'||action.scope?.type==='project'||definition.triggers.some(t=>t.type==='scheduled')&&action.scope?.type!=='tasks'))errors.push('У проектного действия нет выбранной задачи для опорной даты.');
  if(!input?.reference)continue;const r=input.reference;
  if(r.source==='step'){
   const previous=prior.get(r.step);
   if(!previous)errors.push('Переменная даты может ссылаться только на предыдущий шаг этой ветви.');
   else if(previous.type!=='create-task')errors.push('У выбранного шага нет созданной задачи для опорной даты.');
   if(previous?.scope?.type==='tasks')errors.push('Результат массового действия содержит несколько задач; выберите однозначную опорную дату.');
  }
  if(r.source==='task'&&definition.triggers.some(t=>t.type==='scheduled'))errors.push('У запуска по расписанию нет исходной задачи для опорной даты.');
  if(r.source==='request'&&!definition.triggers.some(t=>t.type==='webhook'))errors.push('Дата входящего запроса доступна только webhook.');
  if(r.source==='task'&&r.property==='custom'&&fields&&!fields.some(f=>f.id===r.field&&(f.type==='date'||f.type==='formula'&&f.formula?.resultType==='date')))errors.push('Опорное поле даты отсутствует в исходном проекте или имеет другой тип.');
 }prior.set(action.id,action);}}
 return [...new Set(errors)];
}
