import {automationDateReferenceIssues} from './automation-date-types';
import {numericAutomationField,numberComparisonIssues} from './automation-number-types';
import type {Query} from './postgres-adapter';
import type {AutomationDefinition,AutomationCondition,AutomationValue} from './automation-types';
import type {CustomField} from './work-types';
import {readProjectFields} from './custom-fields';
import {validCustomValue} from './custom-field-validation';
import {WorkError} from './work-server';
import {automationConditionSchema,automationProjectActionTypes,automationScopeSchema} from './automation-types';
import {nextAutomationSchedule} from './automation-schedule';
import {automationBindingIssues} from './automation-variable-validation';
import {validEstimateValue} from './time-fields';

const validDate=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v;
const basicTypes:Record<string,string>={title:'text',description:'text',assignee:'member',author:'member',section:'section',due:'date',start:'date',completed:'boolean',priority:'priority',kind:'kind',approval:'approval',collaborators:'people',tags:'tags',projects:'projects','has-comments':'boolean','has-attachments':'boolean',unblocked:'boolean'};
const enums:Record<string,string[]>={priority:['low','normal','high'],kind:['default_task','milestone','approval'],approval:['pending','approved','changes','rejected']};
const taskTriggers=new Set(['added','section-changed','assignee-changed','title-changed','description-changed','due-changed','start-changed','kind-changed','approval-changed','completion-changed','field-changed','collaborator-added','comment-added','attachment-added','unblocked','subtasks-completed','manual','due-approaching','overdue','start-approaching','start-passed','scheduled','webhook','timer-expired']);
export async function automationProjectFields(q:Query,project:string){
 const sources=(await q("SELECT object_id,payload FROM work.asana_sources WHERE kind='project' AND object_id=$1",[project])).rows as {object_id:string;payload:string}[];
 const settings=(await q("SELECT key,value FROM work.auth_settings WHERE key=$1 OR key LIKE 'field-definition:%'",['project-fields:'+project])).rows as {key:string;value:string}[];
 return readProjectFields(sources,settings)[project]||[];
}
export async function validateAutomationDefinition(q:Query,d:AutomationDefinition,project:string,owner:string,checkBindings=true){
 if(!(await q('SELECT id FROM work.projects WHERE id=$1 AND archived=0 FOR SHARE',[project])).rows.length)throw new WorkError('Проект недоступен или находится в архиве.',409);
 if(!(await q('SELECT id FROM work.accounts WHERE id=$1 AND active=1 FOR SHARE',[owner])).rows.length)throw new WorkError('Владелец правила не может выполнять автоматизации.',409);
 await q('SELECT pg_advisory_xact_lock_shared(73526505)',[]);
 const fields=await automationProjectFields(q,project);
 if(checkBindings){const issue=automationBindingIssues(d,fields)[0];if(issue)throw new WorkError(issue);}
 const members=new Set((await q('SELECT id FROM work.members',[])).rows.map(r=>String(r.id)));
 const projects=new Set((await q('SELECT id FROM work.projects',[])).rows.map(r=>String(r.id)));
 const sections=new Set((await q('SELECT id FROM work.sections WHERE project_id=$1 FOR SHARE',[project])).rows.map(r=>String(r.id)));
 const referencedForms=[...d.conditions,...d.branches.flatMap(b=>b.conditions)].some(c=>c.field==='form');
 const forms=new Set(referencedForms?(await q('SELECT id FROM work.project_forms WHERE project_id=$1 AND deleted=false FOR SHARE',[project])).rows.map(r=>String(r.id)):[]);
 if(checkBindings)for(const issue of automationDateReferenceIssues(d,fields))throw new WorkError(issue);
 const typeOf=(field:string)=>{const f=fields.find(f=>f.id===field.slice(7));return field.startsWith('custom:')?f?.type==='formula'&&numericAutomationField(f)?'number':f?.type:basicTypes[field];};
 function checkValue(field:string,v:AutomationValue|undefined,scalar=false){
  const type=typeOf(field);if(!type)throw new WorkError('Поле условия или действия отсутствует в проекте.',409);
  if(v===undefined)return;
  if(v===null){if(['boolean','priority','kind','approval','formula'].includes(type))throw new WorkError('Для выбранного поля укажите значение.');return;}
  if(field.startsWith('custom:')){
   const f=fields.find(f=>f.id===field.slice(7))!;
   if(f.timeKind){if(typeof v!=='number'||!Number.isFinite(v))throw new WorkError('Укажите числовую длительность в минутах.');return;}
   // Conditions may read readonly results; actions check readonly separately below.
   if(type==='formula')throw new WorkError('Условия по вычисляемым полям пока не подключены. Сохраните черновик.',409);
   const checked={...f,type,readOnly:false,options:f.options.map(o=>({...o,enabled:true}))} as CustomField;
   const value=scalar&&['people','multi_enum'].includes(type)&&typeof v==='string'?[v]:v;
   if(typeof value==='boolean'||!validCustomValue(checked,value))throw new WorkError('Значение поля «'+f.name+'» не соответствует его типу.');
   if(type==='people'&&Array.isArray(value)&&value.some(id=>!members.has(id)))throw new WorkError('Участник поля не найден.');
  }else if(type==='member'&&(typeof v!=='string'||!members.has(v)))throw new WorkError('Участник условия не найден.');
  else if(type==='projects'&&(typeof v!=='string'||!projects.has(v)))throw new WorkError('Проект условия не найден.');
  else if(type==='section'&&(typeof v!=='string'||!sections.has(v)))throw new WorkError('Раздел условия не принадлежит этому проекту.');
  else if(type==='date'&&!validDate(v))throw new WorkError('Укажите корректную дату условия.');
  else if(type==='boolean'&&typeof v!=='boolean')throw new WorkError('Укажите статус выполнения задачи.');
  else if(enums[type]&&(typeof v!=='string'||!enums[type].includes(v)))throw new WorkError('Вариант стандартного поля не найден.');
  else if(type==='people'&&!(scalar&&typeof v==='string'&&members.has(v)||Array.isArray(v)&&new Set(v).size===v.length&&v.every(id=>members.has(id))))throw new WorkError('Выберите участников команды.');
  else if(type==='tags'&&!(scalar&&typeof v==='string'||Array.isArray(v)&&new Set(v).size===v.length))throw new WorkError('Укажите метки задачи.');
  else if(type==='text'&&typeof v!=='string')throw new WorkError('Укажите текст условия.');
 }
 function condition(c:AutomationCondition){
  if(c.field==='form'){
   if(c.operator!=='is'||typeof c.value!=='string'||!c.value||c.to!==undefined||c.comparison!==undefined)throw new WorkError('Выберите одну форму для условия.');
   if(!forms.has(c.value))throw new WorkError('Форма условия отсутствует в выбранном проекте или удалена.',409);return;
  }
  if(c.field==='subtasks-completed'){
   if(c.operator!=='is'||typeof c.value!=='boolean'||c.to!==undefined||c.comparison!==undefined)throw new WorkError('Выберите статус всех подзадач.');return;
  }
  if(c.field==='number'){
   const issue=numberComparisonIssues(c.comparison,c.operator)[0];if(issue)throw new WorkError(issue);
   for(const operand of [c.comparison?.left,c.comparison?.right])if(operand?.kind==='field'&&!fields.some(f=>'custom:'+f.id===operand.field&&numericAutomationField(f)))throw new WorkError('Числовое поле условия отсутствует в выбранном проекте или имеет другой тип.',409);
   return;
  }
  const type=typeOf(c.field);if(!type)throw new WorkError('Поле условия отсутствует в проекте.',409);
  if(type==='timer')throw new WorkError('Для таймера используйте событие «Таймер истёк». Условия по остатку пока не подключены.',409);
  if(type==='formula')throw new WorkError('Условия по вычисляемым полям пока не подключены. Сохраните черновик.',409);
  const allowed=type==='projects'?['one-of','none-of']:['is','not','empty','not-empty',...(['member','section','priority','kind','approval','enum'].includes(type)?['one-of','none-of']:[]),...(['text','people','multi_enum','tags'].includes(type)?['contains','not-contains']:[]),...(type==='number'||type==='formula'?['greater','less','greater-equal','less-equal','between']:[]),...(type==='date'?['before','after','between']:[])];
  if(!allowed.includes(c.operator))throw new WorkError('Оператор не подходит для выбранного поля.');
  if(['empty','not-empty'].includes(c.operator)){if(c.value!==undefined||c.to!==undefined)throw new WorkError('Для пустого значения не нужны границы.');return;}
  if(c.operator!=='between'&&c.to!==undefined)throw new WorkError('Вторая граница нужна только для диапазона.');
  if(['one-of','none-of'].includes(c.operator)){if(!Array.isArray(c.value)||!c.value.length||new Set(c.value).size!==c.value.length)throw new WorkError('Выберите непустой список разных значений.');for(const value of c.value)checkValue(c.field,value);return;}
  checkValue(c.field,c.value,['contains','not-contains'].includes(c.operator));
  if(['before','after','greater','less','greater-equal','less-equal','between'].includes(c.operator)&&c.value===null)throw new WorkError('Укажите значение сравнения.');
  if(c.operator==='between'){checkValue(c.field,c.to);if(!(typeof c.value==='number'&&typeof c.to==='number'&&c.value<=c.to||typeof c.value==='string'&&typeof c.to==='string'&&c.value<=c.to))throw new WorkError('Начало диапазона должно быть не позже его конца.');}
 }
 for(const t of d.triggers){
  if(t.subtaskMode!==undefined&&t.type!=='subtasks-completed')throw new WorkError('Режим подзадач относится только к событию их статуса.');
  if(!taskTriggers.has(t.type))throw new WorkError('Этот источник запуска пока не подключён. Сохраните правило как черновик.',409);
  const clock=['due-approaching','overdue','start-approaching','start-passed'].includes(t.type);
  if(clock&&d.source==='subtasks')throw new WorkError('События по датам применяются к задачам, а не к подзадачам.');
  if(t.field!==undefined&&!['field-changed','timer-expired'].includes(t.type)||t.label!==undefined&&t.type!=='manual'||!clock&&(t.offset!==undefined||t.unit!==undefined||t.periodMode!==undefined)||clock&&t.value!==undefined)throw new WorkError('В настройке события есть неподходящие параметры.');
  if(t.type==='timer-expired'&&typeOf(t.field!)!=='timer')throw new WorkError('Поле события не является таймером этого проекта.',409);
  if(t.value!==undefined){const field=t.type==='field-changed'?t.field:({'section-changed':'section','assignee-changed':'assignee','title-changed':'title','description-changed':'description','due-changed':'due','start-changed':'start','kind-changed':'kind','approval-changed':'approval','completion-changed':'completed','subtasks-completed':'completed','collaborator-added':'collaborators'} as Record<string,string>)[t.type];if(!field)throw new WorkError('Для этого события не предусмотрено значение.');checkValue(field,t.value,t.type==='collaborator-added');}
  if(t.type==='field-changed'&&typeOf(t.field!)==='timer')throw new WorkError('Для таймера используйте событие «Таймер истёк».',409);
  if(t.type==='field-changed'&&!typeOf(t.field!))throw new WorkError('Поле события отсутствует в проекте.',409);
  if(t.type==='webhook'){
   if(d.source!=='all')throw new WorkError('Webhook использует задачу из запроса. Область запуска менять нельзя.');
   if(!(await q('SELECT trigger_id FROM work.automation_webhooks WHERE trigger_id=$1 AND project_id=$2 AND owner=$3',[t.id,project,owner])).rows.length)throw new WorkError('Сначала дождитесь подготовки адреса webhook.',409);
  }
  if(t.type==='scheduled'){
   if(d.source!=='all')throw new WorkError('Плановое событие относится к проекту, а не к отдельным задачам или подзадачам.');
   const now=new Date().toISOString();if(!nextAutomationSchedule(t.schedule!,d.timeZone,now,now))throw new WorkError('У этого расписания нет будущих дат. Выберите другой день или интервал.');
   if([...d.conditions,...d.branches.flatMap(b=>b.conditions)].some(c=>!['title','description','assignee','due','completed','collaborators'].includes(c.field)))throw new WorkError('В плановом правиле общие условия проверяют проект. Фильтры задач задаются в области действия.');
  }
 }
 for(const c of [...d.conditions,...d.branches.flatMap(b=>b.conditions)])condition(c);
 async function target(projectId:string,section?:string){if(!(await q('SELECT id FROM work.projects WHERE id=$1 AND archived=0 FOR SHARE',[projectId])).rows.length)throw new WorkError('Проект действия недоступен.',409);if(section&&!(await q('SELECT id FROM work.sections WHERE id=$1 AND project_id=$2 FOR SHARE',[section,projectId])).rows.length)throw new WorkError('Раздел действия не принадлежит выбранному проекту.');}
 for(const a of d.branches.flatMap(b=>b.actions)){
  if(a.scope){
   const scope=automationScopeSchema.parse(a.scope);await target(scope.project);
   if(scope.type==='tasks'){
    // Reuse every task field/operator/reference validator in the target project.
    const {scope:unused,...plain}=a;void unused;
    await validateAutomationDefinition(q,{...d,source:'all',triggers:[{id:d.triggers[0].id,type:'added'}],conditions:scope.selection==='filtered'?(scope.conditions||[]).map(c=>automationConditionSchema.parse(c)):[],conditionMode:scope.conditionMode||'all',branches:[{id:d.branches[0].id,name:'',otherwise:false,conditionMode:'all',conditions:[],actions:[plain]}]},scope.project,owner,false);
    continue;
   }
  }
  if((automationProjectActionTypes as readonly string[]).includes(a.type)){
   if(a.type==='project-owner'&&!a.bindings?.member&&a.member&&!members.has(a.member)||a.type==='project-members'&&(new Set(a.members).size!==a.members.length||a.members.some(id=>!members.has(id))))throw new WorkError('Участник проектного действия недоступен.');
   if(a.type==='project-portfolio'&&!(await q('SELECT id FROM work.portfolios WHERE id=$1 FOR SHARE',[a.portfolio])).rows.length)throw new WorkError('Портфель действия недоступен.',409);
   continue;
  }
  if(a.type==='assign'&&a.mode==='round-robin'&&(!a.members?.length||a.members.some(id=>!members.has(id))))throw new WorkError('Участник очереди назначения не найден.');
  if(a.type==='assign'&&!a.bindings?.member&&a.member&&!members.has(a.member)||a.type==='create-task'&&!a.bindings?.assignee&&a.assignee&&!members.has(a.assignee))throw new WorkError('Исполнитель действия не найден.');
  if(a.type==='move-section'&&!sections.has(a.section))throw new WorkError('Раздел действия не принадлежит проекту.');
  if(a.type==='collaborators'&&(new Set(a.members).size!==a.members.length||a.members.some(id=>!members.has(id))))throw new WorkError('Участник действия не найден или повторяется.');
  if(['add-project','remove-project','create-task'].includes(a.type)&&'project' in a)await target(a.project,'section' in a?a.section:undefined);
  if(a.type==='field'){const field=a.field.startsWith('custom:')?fields.find(f=>f.id===a.field.slice(7)):undefined;if(a.field!=='priority'&&(!field||field.readOnly))throw new WorkError('Поле действия недоступно для изменения.',409);if(a.bindings?.value)continue;if(typeof a.value==='string'&&a.value.length>3000&&a.field.startsWith('custom:'))throw new WorkError('Текст поля не может превышать 3000 символов.');checkValue(a.field,a.value);if(field&&(field.timeKind?!validEstimateValue(a.value):typeof a.value==='boolean'||!validCustomValue(field,a.value)))throw new WorkError('Поле действия содержит недоступный вариант или неверное значение.');if(a.field==='priority'&&a.value===null)throw new WorkError('Приоритет нельзя очистить.');}
  if(a.type==='timer'){const field=fields.find(f=>f.id===a.field);if(!field||field.type!=='timer'||field.readOnly)throw new WorkError('Поле действия не является доступным таймером этого проекта.',409);}
 }
}
