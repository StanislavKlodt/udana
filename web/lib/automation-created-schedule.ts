import type {AutomationVariableTask} from './automation-variables';
import type {AutomationAction} from './automation-types';
import type {Query} from './postgres-adapter';
import type {AutomationActionContext} from './automation-actions';
import {automationDateRangePatch} from './automation-dates';
// Use the same task scheduling validator for ordinary, subtask and project actions.
export async function automationCreatedSchedule(q:Query,action:Extract<AutomationAction,{type:'create-task'}>,context:AutomationActionContext,target?:AutomationVariableTask){
 const resolved=await automationDateRangePatch(q,{...(action.dueSpec!==undefined?{due:action.dueSpec}:{}),...(action.startSpec!==undefined?{start:action.startSpec}:{})},{...(context.variables||{at:context.at,timeZone:context.timeZone}),target},context.sourceProject||context.variables?.project.id||context.project,{});
 return {...(action.due!==undefined?{due:action.due}:{}),...(action.start!==undefined?{start:action.start}:{}),...(action.dueTime!==undefined?{dueTime:action.dueTime}:{}),...(action.startTime!==undefined?{startTime:action.startTime}:{}),...(action.dueTime||action.startTime?{timeZone:context.timeZone}:{}),...resolved};
}
