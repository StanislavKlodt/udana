import type {Query} from './postgres-adapter';
import type {AutomationCondition,AutomationSnapshot} from './automation-types';

export const automationTaskFactFields=['has-comments','has-attachments','unblocked','subtasks-completed','form'] as const;
// Read current facts in one bounded batch. Deleted comments and files remain in
// history, but must not satisfy a presence condition.
export async function applyAutomationTaskFacts(q:Query,snapshots:AutomationSnapshot[],conditions:AutomationCondition[]){
 const wanted=new Set(conditions.map(c=>c.field));
 if(!snapshots.length||!automationTaskFactFields.some(field=>wanted.has(field)))return snapshots;
 const ids=[...new Set(snapshots.map(s=>s.id))];
 const rows=(await q(`SELECT t.id,
  CASE WHEN $2 THEN EXISTS(SELECT 1 FROM work.comments c LEFT JOIN work.comment_states s ON s.comment_id=c.id WHERE c.task_id=t.id AND COALESCE(s.deleted,0)=0) END has_comments,
  CASE WHEN $3 THEN (EXISTS(SELECT 1 FROM work.task_files f WHERE f.task_id=t.id AND f.deleted=0) OR EXISTS(SELECT 1 FROM work.asana_attachments a WHERE a.parent_id=t.id)) END has_attachments,
  CASE WHEN $4 THEN NOT (work.automation_relationship_state(t.id)->>'blocked')::boolean END unblocked,
  CASE WHEN $5 THEN (SELECT CASE WHEN count(*)=0 THEN NULL WHEN bool_and(c.completed=1) THEN true WHEN bool_and(c.completed=0) THEN false ELSE NULL END FROM work.tasks c WHERE c.parent_id=t.id AND c.deleted=0) END subtasks_completed
  FROM work.tasks t WHERE t.id=ANY($1::text[])`,[ids,wanted.has('has-comments'),wanted.has('has-attachments'),wanted.has('unblocked'),wanted.has('subtasks-completed')])).rows;
 const forms=new Map<string,string[]>();
 if(wanted.has('form'))for(const row of (await q('SELECT task_id,form_id FROM work.form_submissions WHERE task_id=ANY($1::text[])',[ids])).rows){const list=forms.get(String(row.task_id))||[];list.push(String(row.form_id));forms.set(String(row.task_id),list);}
 const facts=new Map(rows.map(row=>[String(row.id),row]));
 return snapshots.map(snapshot=>{
  const row=facts.get(snapshot.id);if(!row)throw Error('Задача условия больше не доступна.');
  const values={...snapshot.values};
  for(const [field,column] of [['has-comments','has_comments'],['has-attachments','has_attachments'],['unblocked','unblocked']] as const)if(wanted.has(field))values[field]=Boolean(row[column]);
  if(wanted.has('subtasks-completed'))values['subtasks-completed']=row.subtasks_completed===null?null:Boolean(row.subtasks_completed);
  if(wanted.has('form'))values.form=forms.get(snapshot.id)||[];
  return {...snapshot,values};
 });
}
