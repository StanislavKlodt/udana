import type {Query} from './postgres-adapter';
import type {Task,Link,CustomField,WorkData,TaskDetails} from './work-types';
import type {AutomationSnapshot,AutomationCondition} from './automation-types';
import {automationProjectFields} from './automation-validation';
import {metadataFromAutomationContext} from './automation-snapshots';
import {readTaskMetadata,type TaskMetadata} from './task-metadata-server';
import {applyFormulaValues} from './field-formula';
import {numberConditionFields,numericAutomationField} from './automation-number-types';
import {readTimeValues,timeCustomValues} from './time-tracking-values';

export async function automationFormulaMetadata(q:Query,task:Task,meta:TaskMetadata,links:Link[],project:string,fields:CustomField[],at:string,preserveTime=false){
 if(!fields.some(f=>f.type==='formula'&&f.formula))return meta;
 // Descendants are needed only for a Rollup. Ordinary formulas reuse the input
 // snapshot directly rather than querying every child for each comparison.
 const descendants=fields.some(f=>f.formula&&/\bRollup\s*\(/.test(f.formula.expression))?(await q(`WITH RECURSIVE tree AS (
  SELECT id FROM work.tasks WHERE parent_id=$1 AND deleted=0
  UNION SELECT t.id FROM work.tasks t JOIN tree p ON t.parent_id=p.id WHERE t.deleted=0)
  SELECT t.* FROM work.tasks t JOIN tree p ON p.id=t.id WHERE t.id<>$1 ORDER BY t.id`,[task.id])).rows as Task[]:[];
 const children=descendants.length?await readTaskMetadata(q,descendants):new Map<string,TaskMetadata>();
 const childLinks=descendants.length?(await q('SELECT * FROM work.task_projects WHERE task_id=ANY($1::text[])',[descendants.map(t=>t.id)])).rows as Link[]:[];
 const projectFields:NonNullable<WorkData['projectFields']>={[project]:fields};
 for(const id of new Set(childLinks.map(l=>l.project_id)))if(!projectFields[id])projectFields[id]=await automationProjectFields(q,id);
 const details=Object.fromEntries([[task.id,meta],...children]) as Record<string,TaskDetails>;
 const time=await readTimeValues(q,[...(!preserveTime?[task.id]:[]),...descendants.map(t=>t.id)]);
 for(const [id,values] of time)if(details[id])details[id]={...details[id],customValues:{...details[id].customValues,...timeCustomValues(values)}};
 const data:WorkData={me:{id:task.author,name:'',email:''},members:[],projects:[],sections:[],tasks:[task,...descendants],links:[...links,...childLinks],taskDetails:details,projectFields,comments:[],events:[],inbox:[],portfolios:[],portfolioLinks:[]};
 return applyFormulaValues(data,Date.parse(at)).taskDetails?.[task.id]||meta;
}

export async function applyAutomationFormulaConditions(q:Query,snapshots:AutomationSnapshot[],conditions:AutomationCondition[],project:string,at:string){
 const referenced=numberConditionFields(conditions);if(!snapshots.length||!referenced.length)return snapshots;
 const fields=await automationProjectFields(q,project);
 for(const c of conditions)if(c.field==='number')for(const operand of [c.comparison?.left,c.comparison?.right])if(operand?.kind==='field'&&!fields.some(f=>'custom:'+f.id===operand.field&&numericAutomationField(f)))throw Error('Числовое поле условия отсутствует в выбранном проекте или имеет другой тип.');
 const formulas=fields.filter(f=>f.type==='formula'&&referenced.includes('custom:'+f.id));if(!formulas.length)return snapshots;
 const contexts=(await q('SELECT t.id,work.automation_context(t.id) context FROM work.tasks t WHERE t.id=ANY($1::text[])',[[...new Set(snapshots.map(s=>s.id))]])).rows;
 const computed=new Map<string,TaskMetadata>();
 for(const row of contexts){const context=row.context as Record<string,unknown>,task=context.task as Task,links=context.links as Link[];
  computed.set(String(row.id),await automationFormulaMetadata(q,task,metadataFromAutomationContext(context),links,project,fields,at));}
 return snapshots.map(s=>{const meta=computed.get(s.id);if(!meta)throw Error('Задача вычисляемого условия больше не доступна.');
  const values={...s.values};for(const f of formulas)values['custom:'+f.id]=meta.customValues?.[f.id]??null;
  return {...s,values,formulaErrors:{...s.formulaErrors,...meta.formulaErrors}};
 });
}
