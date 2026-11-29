import type {Query} from './postgres-adapter';
import type {AutomationAction} from './automation-types';
import type {AutomationActionContext} from './automation-actions';
import {WorkError} from './work-server';

// The caller holds the task graph lock and transaction. Rotation and assignment
// roll back together; an exact causal retry reuses the original selection.
export async function nextAutomationAssignee(q:Query,action:Extract<AutomationAction,{type:'assign'}>,context:AutomationActionContext){
 const members=action.members;
 if(action.mode!=='round-robin'||!members?.length||new Set(members).size!==members.length)throw new WorkError('Укажите разных участников очереди назначения.');
 const key=[context.root,context.rule,context.task,action.id];
 const previous=(await q('SELECT member_id FROM work.automation_rotation_assignments WHERE root_id=$1 AND rule_id=$2 AND task_id=$3 AND action_id=$4',key)).rows[0];
 if(previous)return String(previous.member_id);
 if((await q('SELECT id FROM work.members WHERE id=ANY($1::text[]) FOR SHARE',[members])).rows.length!==members.length)throw new WorkError('Участник очереди назначения не найден.');
 const state=(await q(`INSERT INTO work.automation_rotations(rule_id,action_id,members,next_position) VALUES($1,$2,$3,1%cardinality($3::text[]))
  ON CONFLICT(rule_id,action_id) DO UPDATE SET members=excluded.members,next_position=CASE WHEN automation_rotations.members=excluded.members THEN (automation_rotations.next_position+1)%cardinality(excluded.members) ELSE excluded.next_position END
  RETURNING (next_position+cardinality(members)-1)%cardinality(members) AS position`,[context.rule,action.id,members])).rows[0];
 const member=members[Number(state.position)];
 await q('INSERT INTO work.automation_rotation_assignments(root_id,rule_id,task_id,action_id,member_id) VALUES($1,$2,$3,$4,$5)',[...key,member]);
 return member;
}
