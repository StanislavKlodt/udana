import type {WorkData} from './work-types';
import type {SearchRequest} from './search-schema';
import {searchWork,taskProjects} from './work-search';
export function searchExport(data:WorkData,s:SearchRequest,today:string,format:'csv'|'json'){
 const r=searchWork(data,s,today),kind=s.category==='all'?'tasks':s.category;
 const rows=kind==='tasks'?r.tasks.map(t=>({'Название':t.title,'Исполнитель':data.members.find(m=>m.id===t.assignee)?.name||'','Срок':t.due||'','Проекты':taskProjects(t,data),'Теги':t.tags,'Завершена':!!t.completed,'ID':t.id})):kind==='messages'?r.messages.map(m=>({'Название':m.title,'Текст':m.body,'Автор':data.members.find(p=>p.id===m.author)?.name||'','Дата':m.created,'ID':m.id})):kind==='tags'?r.tags.map(tag=>({'Тег':tag})):r[kind];
 if(format==='json')return JSON.stringify({request:s,results:rows},null,2);
 const keys=[...new Set(rows.flatMap(row=>Object.keys(row)))],quote=(v:unknown)=>{let text=String(v??'');if(/^[\s]*[=+@-]/.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"';};
 return '\ufeff'+[keys.map(quote).join(';'),...rows.map(row=>keys.map(k=>quote((row as Record<string,unknown>)[k])).join(';'))].join('\r\n');
}
