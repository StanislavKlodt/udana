import type {Event} from './work-types';
const prefix='comment-history-event:';
export function attachCommentHistory(events:Event[],rows:{key:string;value:string}[]){
 const references=new Map(rows.filter(r=>r.key.startsWith(prefix)).map(r=>[r.key.slice(prefix.length),r.value]));
 return events.map(e=>references.has(e.id)?{...e,commentId:references.get(e.id)}:e);
}
