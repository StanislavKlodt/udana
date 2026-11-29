import type {Task} from './work-types';
// A project can contain a parent and its subtask as separate rows. Each is copied once.
export function projectCopyForest(tasks:Task[]){
 const ids=new Set(tasks.map(t=>t.id)),children=new Map<string,Task[]>(),ordered:Task[]=[];
 for(const t of tasks)if(t.parent_id&&ids.has(t.parent_id))children.set(t.parent_id,[...(children.get(t.parent_id)||[]),t]);else ordered.push(t);
 const seen=new Set(ordered.map(t=>t.id));
 for(let i=0;i<ordered.length;i++)for(const child of children.get(ordered[i].id)||[]){if(seen.has(child.id))throw new Error('В структуре подзадач обнаружена замкнутая связь.');ordered.push(child);seen.add(child.id);}
 if(seen.size!==tasks.length)throw new Error('В структуре подзадач обнаружена замкнутая связь.');
 return ordered;
}
