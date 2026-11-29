import {z} from 'zod';
import {automationNumberComparisonSchema,numberComparisonIssues} from './automation-number-types';
import {automationScheduleDraftSchema,automationScheduleSchema} from './automation-schedule';
import {automationBindingsSchema} from './automation-variable-types';
import {automationBindingIssues} from './automation-variable-validation';
import {timerDurationSchema} from './task-timer';
import {automationDateSchema,automationDateRangeSchema,automationDateReferenceIssues,automationStaticDateRangeIssue} from './automation-date-types';
const key=z.string().min(1).max(200),uuid=z.string().uuid();
export const automationValue=z.union([z.string().max(30000),z.number().finite(),z.boolean(),z.array(key).max(100),z.null()]);
export type AutomationValue=z.infer<typeof automationValue>;
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>!isNaN(Date.parse(s))&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s);
const clock=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/,'Укажите время в формате ЧЧ:ММ.').nullable().optional();
export const automationField=z.union([z.enum(['title','description','assignee','due','start','completed','priority','kind','approval','collaborators','author','section','tags','projects','has-comments','has-attachments','unblocked']),z.string().regex(/^custom:[A-Za-z0-9._-]{1,180}$/)]);
export const automationTriggerTypes=['added','section-changed','assignee-changed','title-changed','description-changed','due-changed','start-changed','kind-changed','approval-changed','completion-changed','field-changed','collaborator-added','comment-added','attachment-added','unblocked','subtasks-completed','due-approaching','overdue','start-approaching','start-passed','manual','scheduled','webhook','timer-expired'] as const;
export const automationTriggerBaseSchema=z.object({id:uuid,type:z.enum(automationTriggerTypes),field:automationField.optional(),value:automationValue.optional(),offset:z.number().int().min(0).max(100000).optional(),unit:z.enum(['minute','hour','day','week']).optional(),label:z.string().trim().max(30).optional(),periodMode:z.enum(['preset','custom']).optional(),subtaskMode:z.literal('all-status').optional(),schedule:automationScheduleDraftSchema.optional(),outputName:z.string().max(100).optional()}).strict();
export const automationTriggerSchema=automationTriggerBaseSchema.superRefine((v,c)=>{
 if(v.subtaskMode!==undefined&&v.type!=='subtasks-completed')c.addIssue({code:'custom',message:'Режим подзадач относится только к событию их статуса.'});
 if(v.outputName!==undefined&&(v.type!=='webhook'||!v.outputName.trim()))c.addIssue({code:'custom',message:'Укажите имя результата webhook.'});
 if(v.type==='field-changed'&&(!v.field?.startsWith('custom:')))c.addIssue({code:'custom',message:'Выберите настраиваемое поле.'});
 if(v.type==='timer-expired'&&(!v.field?.startsWith('custom:')||v.value!==undefined))c.addIssue({code:'custom',message:'Выберите поле таймера для события истечения.'});
 if(['due-approaching','overdue','start-approaching','start-passed'].includes(v.type)&&(!v.unit||v.offset===undefined))c.addIssue({code:'custom',message:'Укажите период для события по дате.'});
 if(['overdue','start-passed'].includes(v.type)&&v.offset!==undefined&&v.offset<1)c.addIssue({code:'custom',message:'Для события после даты укажите период не меньше единицы.'});
 if(v.type==='manual'&&!v.label)c.addIssue({code:'custom',message:'Укажите название команды ручного запуска.'});
 if(v.type==='scheduled'){
  const parsed=automationScheduleSchema.safeParse(v.schedule);
  if(!parsed.success)for(const issue of parsed.error.issues)c.addIssue({code:'custom',message:issue.message,path:['schedule',...issue.path]});
 }else if(v.schedule!==undefined)c.addIssue({code:'custom',message:'Расписание допустимо только для планового запуска.',path:['schedule']});
});
export const automationConditionBaseSchema=z.object({id:uuid,field:z.union([automationField,z.enum(['number','form','subtasks-completed'])]),operator:z.enum(['is','not','one-of','none-of','empty','not-empty','contains','not-contains','before','after','greater','less','less-equal','greater-equal','between']),value:automationValue.optional(),to:automationValue.optional(),comparison:automationNumberComparisonSchema.optional()}).strict();
export const automationConditionSchema=automationConditionBaseSchema.superRefine((v,c)=>{
 if(v.field==='number'){
  for(const message of numberComparisonIssues(v.comparison,v.operator))c.addIssue({code:'custom',message});
  if(v.value!==undefined||v.to!==undefined)c.addIssue({code:'custom',message:'У числового сравнения задайте значения в его двух источниках.'});
  return;
 }
 if(v.comparison!==undefined)c.addIssue({code:'custom',message:'Два источника значений относятся только к числовому сравнению.'});
 if(['form','subtasks-completed'].includes(v.field)){
  if(v.operator!=='is'||v.to!==undefined)c.addIssue({code:'custom',message:'Для формы или всех подзадач выберите один вариант условия.'});
  if(v.field==='form'&&(typeof v.value!=='string'||!v.value))c.addIssue({code:'custom',message:'Выберите форму этого проекта.'});
  if(v.field==='subtasks-completed'&&typeof v.value!=='boolean')c.addIssue({code:'custom',message:'Выберите статус всех подзадач.'});
 }
 if(!['empty','not-empty'].includes(v.operator)&&v.value===undefined)c.addIssue({code:'custom',message:'Укажите значение условия.'});
 if(v.operator==='between'&&v.to===undefined)c.addIssue({code:'custom',message:'Укажите обе границы.'});
 if(['one-of','none-of'].includes(v.operator)&&(!Array.isArray(v.value)||!v.value.length||new Set(v.value).size!==v.value.length))c.addIssue({code:'custom',message:'Выберите непустой список разных значений.'});
 if(['before','after'].includes(v.operator)&&!['due','start'].includes(v.field)&&!v.field.startsWith('custom:'))c.addIssue({code:'custom',message:'Это условие применяется к дате.'});
});
export const automationScopeDraftSchema=z.object({type:z.enum(['project','tasks']),project:key.optional(),selection:z.enum(['all','filtered']).optional(),conditionMode:z.enum(['all','any']).optional(),conditions:z.array(automationConditionBaseSchema.partial().extend({id:uuid})).max(20).optional()}).strict();
export const automationScopeSchema=automationScopeDraftSchema.required({project:true}).superRefine((s,c)=>{
 if(s.type==='project'&&(s.selection!==undefined||s.conditionMode!==undefined||s.conditions!==undefined))c.addIssue({code:'custom',message:'Фильтры задач не относятся к действию над проектом.'});
 if(s.type==='tasks'&&!s.selection)c.addIssue({code:'custom',message:'Выберите все задачи или задачи по фильтрам.'});
 if(s.type==='tasks'&&s.selection==='filtered'){
  if(!s.conditions?.length)c.addIssue({code:'custom',message:'Добавьте фильтр для выбора задач.'});
  for(const [index,value] of (s.conditions||[]).entries()){const parsed=automationConditionSchema.safeParse(value);if(!parsed.success)for(const issue of parsed.error.issues)c.addIssue({code:'custom',message:issue.message,path:['conditions',index,...issue.path]});}
 }
});
export const automationProjectActionTypes=['project-title','project-owner','project-members','project-complete','project-archive','project-date','project-portfolio'] as const;
const actionBase={id:uuid,scope:automationScopeDraftSchema.optional(),bindings:automationBindingsSchema.optional(),outputName:z.string().trim().min(1).max(100).optional()};
export const automationActionSchema=z.discriminatedUnion('type',[
 z.object({...actionBase,type:z.literal('assign'),member:key.nullable(),mode:z.literal('round-robin').optional(),members:z.array(key).min(1).max(100).optional()}).strict(),
 z.object({...actionBase,type:z.literal('move-section'),section:key}).strict(),
 z.object({...actionBase,type:z.literal('add-project'),project:key,section:key}).strict(),
 z.object({...actionBase,type:z.literal('remove-project'),project:key}).strict(),
 z.object({...actionBase,type:z.literal('complete'),completed:z.boolean()}).strict(),
 z.object({...actionBase,type:z.literal('field'),field:automationField,value:automationValue}).strict(),
 z.object({...actionBase,type:z.literal('timer'),field:key,operation:z.enum(['start','pause','resume']),duration:timerDurationSchema.optional()}).strict(),
 z.object({...actionBase,type:z.literal('date'),dates:automationDateRangeSchema.optional(),field:z.enum(['due','start']).optional(),date:date.nullable().optional(),time:clock,offset:z.number().int().min(-36500).max(36500).optional(),basis:z.enum(['today','due','start']).optional()}).strict(),
 z.object({...actionBase,type:z.literal('title'),text:z.string().trim().max(300)}).strict(),
 z.object({...actionBase,type:z.literal('description'),text:z.string().max(30000)}).strict(),
 z.object({...actionBase,type:z.literal('comment'),text:z.string().trim().max(15000)}).strict(),
 z.object({...actionBase,type:z.literal('collaborators'),mode:z.enum(['add','remove']),members:z.array(key).min(1).max(100)}).strict(),
 z.object({...actionBase,type:z.literal('kind'),kind:z.enum(['default_task','milestone','approval'])}).strict(),
 z.object({...actionBase,type:z.literal('approval'),status:z.enum(['pending','approved','changes','rejected'])}).strict(),
 z.object({...actionBase,type:z.literal('create-task'),title:z.string().trim().max(300),description:z.string().max(30000).default(''),project:key,section:key,assignee:key.nullable().default(null),due:date.nullable().optional(),start:date.nullable().optional(),dueTime:clock,startTime:clock,dueSpec:automationDateSchema.nullable().optional(),startSpec:automationDateSchema.nullable().optional(),subtask:z.boolean().default(false),kind:z.enum(['default_task','milestone','approval']).default('default_task')}).strict(),
 z.object({...actionBase,type:z.literal('project-title'),text:z.string().trim().max(300)}).strict(),
 z.object({...actionBase,type:z.literal('project-owner'),member:key.nullable()}).strict(),
 z.object({...actionBase,type:z.literal('project-members'),mode:z.enum(['add','remove']),members:z.array(key).min(1).max(100)}).strict(),
 z.object({...actionBase,type:z.literal('project-complete'),completed:z.boolean()}).strict(),
 z.object({...actionBase,type:z.literal('project-archive'),archived:z.boolean()}).strict(),
 z.object({...actionBase,type:z.literal('project-date'),date:date.nullable().optional(),offset:z.number().int().min(-36500).max(36500).optional(),basis:z.enum(['today','due']).optional()}).strict(),
 z.object({...actionBase,type:z.literal('project-portfolio'),portfolio:key,mode:z.enum(['add','move'])}).strict(),
]);
const conditions=z.array(automationConditionSchema).max(20),actions=z.array(automationActionSchema).min(1).max(20);
export const automationDefinitionBaseSchema=z.object({name:z.string().trim().min(1).max(100),description:z.string().max(200).default(''),sourceOutputName:z.string().max(100).optional(),source:z.enum(['all','tasks','subtasks']).default('all'),triggerViaRules:z.boolean().default(true),timeZone:z.string().max(100).default('Europe/Moscow').refine(s=>{try{new Intl.DateTimeFormat('en',{timeZone:s});return true;}catch{return false;}},{message:'Укажите существующий часовой пояс.'}),triggers:z.array(automationTriggerSchema).min(1).max(20),conditionMode:z.enum(['all','any']).default('all'),conditions:conditions.default([]),branches:z.array(z.object({id:uuid,name:z.string().max(200).default(''),otherwise:z.boolean().default(false),conditionMode:z.enum(['all','any']).default('all'),conditions,actions}).strict()).min(1).max(20)}).strict();
export const automationDefinitionSchema=automationDefinitionBaseSchema.superRefine((v,c)=>{
 if(v.sourceOutputName!==undefined&&!v.sourceOutputName.trim())c.addIssue({code:'custom',message:'Укажите имя результата источника.'});
 if(v.sourceOutputName!==undefined&&v.triggers.some(t=>t.type==='scheduled'))c.addIssue({code:'custom',message:'У планового запуска нет результата исходной задачи для переименования.'});
 for(const message of [...automationBindingIssues(v),...automationDateReferenceIssues(v)])c.addIssue({code:'custom',message});
 const ids=[...v.triggers.map(t=>t.id),...v.conditions.map(t=>t.id),...v.branches.flatMap(b=>[b.id,...b.conditions.map(t=>t.id),...b.actions.flatMap(t=>[t.id,...(t.scope?.conditions||[]).map(c=>c.id)])])];
 if(new Set(ids).size!==ids.length)c.addIssue({code:'custom',message:'Элементы правила должны иметь уникальные идентификаторы.'});
 if(v.branches.reduce((n,b)=>n+b.actions.length,0)>20)c.addIssue({code:'custom',message:'В правиле не более двадцати действий.'});
 if(v.triggers.filter(t=>t.type==='manual').length>1)c.addIssue({code:'custom',message:'В правиле только одна команда ручного запуска.'});
 if(v.triggers.some(t=>['scheduled','webhook'].includes(t.type))&&v.triggers.length>1)c.addIssue({code:'custom',message:'Запуск по расписанию или webhook использует отдельный источник.'});
 for(const [i,b] of v.branches.entries()){
  if(b.otherwise&&(i!==v.branches.length-1||b.conditions.length))c.addIssue({code:'custom',message:'Ветка «Иначе» последняя и не имеет условий.'});
  if(!b.otherwise&&!b.conditions.length&&v.branches.length>1)c.addIssue({code:'custom',message:'Для условной ветки задайте условия.'});
  for(const a of b.actions){if(a.type==='assign'&&(a.mode==='round-robin'&&(!a.members?.length||a.member!==null||new Set(a.members).size!==a.members.length)||!a.mode&&a.members!==undefined))c.addIssue({code:'custom',message:'Выберите разных участников по порядку для распределения.'});
   if(a.type==='timer'&&(a.operation==='start'&&a.duration===undefined||a.operation!=='start'&&a.duration!==undefined))c.addIssue({code:'custom',message:'Длительность таймера нужна только для нового запуска.'});
   if(['title','comment','project-title'].includes(a.type)&&'text' in a&&!a.text.trim()&&!a.bindings?.text||a.type==='create-task'&&!a.title.trim()&&!a.bindings?.title)c.addIssue({code:'custom',message:'Укажите текст действия или переменную.'});
   if((a.type==='date'&&!a.dates||a.type==='project-date')&&(!a.bindings?.date&&a.date===undefined&&(a.offset===undefined||!a.basis)||a.date!==undefined&&(a.offset!==undefined||a.basis!==undefined)||a.bindings?.date&&(a.offset!==undefined||a.basis!==undefined)))c.addIssue({code:'custom',message:'Дата должна быть фиксированной, относительной или переменной.'});
   if(a.type==='date'){
    if(a.dates){
     const rangeIssue=automationStaticDateRangeIssue(a.dates);if(rangeIssue)c.addIssue({code:'custom',message:rangeIssue});
     if(!Object.keys(a.dates).length)c.addIssue({code:'custom',message:'Укажите срок или начало задачи.'});
     if(a.field!==undefined||a.date!==undefined||a.time!==undefined||a.offset!==undefined||a.basis!==undefined||a.bindings?.date)c.addIssue({code:'custom',message:'Нельзя смешивать две настройки изменения даты.'});
     if(a.dates.due===null&&a.dates.start)c.addIssue({code:'custom',message:'Нельзя одновременно убрать срок и задать начало задачи.'});
    }else if(!a.field)c.addIssue({code:'custom',message:'Выберите изменяемую дату.'});
   }
   if(a.type==='date'&&a.time&&a.date===null&&!a.bindings?.date)c.addIssue({code:'custom',message:'Для времени укажите дату.'});
   if(a.type==='create-task'){
    const rangeIssue=automationStaticDateRangeIssue({due:a.dueSpec!==undefined?a.dueSpec:a.due?{source:'fixed',date:a.due,time:a.dueTime}:undefined,start:a.startSpec!==undefined?a.startSpec:a.start?{source:'fixed',date:a.start,time:a.startTime}:undefined});if(rangeIssue)c.addIssue({code:'custom',message:rangeIssue});
    for(const key of ['due','start'] as const)if(a[key+'Spec' as 'dueSpec'|'startSpec']!==undefined&&(a[key]!==undefined||a.bindings?.[key]||a[key+'Time' as 'dueTime'|'startTime']!==undefined))c.addIssue({code:'custom',message:'Нельзя смешивать две настройки даты новой задачи.'});
    if(a.dueSpec===null&&(a.startSpec||a.start||a.bindings?.start))c.addIssue({code:'custom',message:'Нельзя одновременно убрать срок и задать начало новой задачи.'});
    if(a.startSpec&&!(a.dueSpec||a.due||a.bindings?.due))c.addIssue({code:'custom',message:'Для начала укажите срок новой задачи.'});
    if((a.start||a.bindings?.start||a.dueTime)&&!a.due&&!a.bindings?.due&&!a.dueSpec)c.addIssue({code:'custom',message:'Для начала или времени окончания укажите срок новой задачи.'});
    if(a.startTime&&!a.start&&!a.bindings?.start&&!a.startSpec)c.addIssue({code:'custom',message:'Для времени начала укажите дату начала.'});
    if(a.start&&a.due&&a.start>a.due)c.addIssue({code:'custom',message:'Начало не может быть позже срока новой задачи.'});
    if(a.start&&a.due&&a.start===a.due&&a.startTime&&a.dueTime&&a.startTime>a.dueTime)c.addIssue({code:'custom',message:'Время начала не может быть позже времени окончания.'});
   }
   if(a.type==='field'&&!a.field.startsWith('custom:')&&a.field!=='priority')c.addIssue({code:'custom',message:'Используйте отдельное действие для стандартного поля.'});
   if(a.scope){const scope=automationScopeSchema.safeParse(a.scope);if(!scope.success)for(const issue of scope.error.issues)c.addIssue({code:'custom',message:issue.message,path:['scope',...issue.path]});}
   const projectAction=(automationProjectActionTypes as readonly string[]).includes(a.type);
   if(projectAction&&a.scope?.type!=='project')c.addIssue({code:'custom',message:'Выберите проект для проектного действия.'});
   if(a.scope?.type==='project'&&!projectAction&&a.type!=='create-task')c.addIssue({code:'custom',message:'Это действие применяется к задачам, а не к проекту.'});
   if(a.scope?.type==='tasks'&&projectAction)c.addIssue({code:'custom',message:'Это действие применяется к проекту, а не к его задачам.'});
   if(a.type==='create-task'&&a.scope?.type==='project'&&(a.subtask||a.project!==a.scope.project))c.addIssue({code:'custom',message:'Проектное действие создаёт задачу в выбранном проекте, без исходной родительской задачи.'});
   if(v.triggers.some(t=>t.type==='scheduled')&&!a.scope)c.addIssue({code:'custom',message:'Плановому действию нужна область: проект или задачи проекта.'});
   if(v.triggers.some(t=>t.type==='webhook')&&a.scope)c.addIssue({code:'custom',message:'Webhook использует задачу из запроса. Область действия менять нельзя.'});
  }
 }
});
export type AutomationDefinition=z.infer<typeof automationDefinitionSchema>;
export type AutomationTrigger=z.infer<typeof automationTriggerSchema>;
export type AutomationCondition=z.infer<typeof automationConditionSchema>;
export type AutomationAction=z.infer<typeof automationActionSchema>;
export type AutomationSnapshot={id:string;deleted:boolean;parent:string|null;values:Partial<Record<z.infer<typeof automationField>,AutomationValue>>;formulaErrors?:Record<string,string>;schedule?:{dueAt:string|null;startAt:string|null};timer?:{field:string;generation:string;state:'running'|'paused'|'expired';deadline:string|null};relations?:{blocked:boolean;subtaskCount:number;subtasksComplete:boolean;subtasksIncomplete?:boolean;subtaskStatusSignature?:string;subtaskStatusChanged?:boolean}};
export type AutomationEvent={id:string;project:string;kind:'added'|'changed'|'comment-added'|'attachment-added'|'unblocked'|'subtasks-completed'|'manual'|'scheduled'|'webhook'|'clock'|'timer-expired';before:AutomationSnapshot|null;after:AutomationSnapshot;at:string;previousAt?:string;trace:string[];ruleId?:string;clockTriggerId?:string;webhookTriggerId?:string};
