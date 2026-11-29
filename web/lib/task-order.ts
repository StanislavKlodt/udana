import {z} from 'zod';
export const orderSchema=z.object({version:z.number().int().nonnegative(),ids:z.array(z.string().min(1).max(200)).max(20000)});
export type TaskOrder=z.infer<typeof orderSchema>;
export function completeOrder(saved:string[],valid:string[],fallback:string[]=[]){
 const allowed=new Set(valid);return [...new Set([...saved,...fallback,...valid])].filter(id=>allowed.has(id));
}
export function moveBefore(ids:string[],moving:string,before:string|null){
 if(moving===before)return ids;const next=ids.filter(id=>id!==moving),index=before===null?next.length:next.indexOf(before);
 if(index<0)throw new Error('Позиция не найдена');next.splice(index,0,moving);return next;
}
export function readOrders(rows:{key:string;value:string}[],user:string){
 const taskOrders:Record<string,TaskOrder>={},sectionOrders:Record<string,TaskOrder>={},personal='task-order:user:'+user+':';
 for(const row of rows){let scope='';let target=taskOrders;
  if(row.key.startsWith('task-order:project:'))scope=row.key.slice('task-order:project:'.length);
  else if(row.key.startsWith('task-order:subtasks:'))scope='subtasks:'+row.key.slice('task-order:subtasks:'.length);
  else if(row.key.startsWith(personal))scope=row.key.slice(personal.length);
  else if(row.key.startsWith('section-order:project:')){scope=row.key.slice('section-order:project:'.length);target=sectionOrders;}else continue;
  try{const parsed=orderSchema.safeParse(JSON.parse(row.value));if(parsed.success)target[scope]=parsed.data;}catch{}
 }return {taskOrders,sectionOrders};
}
