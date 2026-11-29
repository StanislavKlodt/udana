import type {Event} from './work-types';

// Comments have their own rows in the feed, including legacy imported comments.
export function visibleTaskEvents(events:Event[],taskId:string){
 return events.filter(e=>e.task_id===taskId&&!/^(Добавлен комментарий|Изменён комментарий)(:|$)/.test(e.body));
}
