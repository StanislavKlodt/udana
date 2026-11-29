import type {AutomationTrigger,AutomationEvent,AutomationSnapshot} from './automation-types';

export function completionTriggerCaption(t:AutomationTrigger){
 if(!['completion-changed','subtasks-completed'].includes(t.type)||typeof t.value!=='boolean')return null;
 if(t.type==='subtasks-completed'&&t.subtaskMode!=='all-status')return t.value?'Все завершены':'Есть незавершённые';
 return t.value?'Завершено':'Не завершено';
}

export function subtaskTriggerMatches(t:AutomationTrigger,e:AutomationEvent){
 const before=e.before?.relations,after=e.after.relations;
 if(e.kind!=='subtasks-completed'||!after?.subtaskCount)return false;
 // Published rules without a mode retain their original completion predicate.
 if(t.subtaskMode!=='all-status')return before?.subtasksComplete!==after.subtasksComplete&&(t.value===undefined||t.value===after.subtasksComplete);
 if(t.value===true)return after.subtasksComplete&&before?.subtasksComplete!==true;
 if(t.value===false)return after.subtasksIncomplete===true&&before?.subtasksIncomplete!==true;
 return !!before?.subtaskStatusSignature&&!!after.subtaskStatusSignature&&before.subtaskStatusSignature!==after.subtaskStatusSignature&&
  (after.subtaskStatusChanged===true||before.subtasksComplete!==after.subtasksComplete||before.subtasksIncomplete!==after.subtasksIncomplete);
}

export function subtaskTriggerStillMatches(t:AutomationTrigger,e:AutomationEvent,current:AutomationSnapshot){
 const now=current.relations,after=e.after.relations;if(!now?.subtaskCount)return false;
 if(t.subtaskMode!=='all-status')return now.subtasksComplete===after?.subtasksComplete;
 if(t.value===true)return now.subtasksComplete;
 if(t.value===false)return now.subtasksIncomplete===true;
 return !!after?.subtaskStatusSignature&&now.subtaskStatusSignature===after.subtaskStatusSignature;
}
