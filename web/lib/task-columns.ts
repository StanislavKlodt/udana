import type {CustomField} from './work-types';
export const taskColumns:[string,string][]=[['assignee','Исполнитель'],['due','Срок выполнения'],['projects','Проекты'],['collaborators','Участники'],['visibility','Доступ к задаче'],['author','Кем создано'],['created','Создано'],['updated','Последнее изменение'],['completed','Выполнено'],['tags','Теги'],['blocked','Заблокировано'],['blocking','Блокирует'],['attachments','Вложения']];
export function columnLabel(id:string,fields:CustomField[]=[]){return id==='name'?'Имя':taskColumns.find(([key])=>key===id)?.[1]||fields.find(f=>'custom:'+f.id===id)?.name||'Поле';}
export function defaultColumnWidth(id:string){return id==='name'?450:id==='projects'?240:id.startsWith('custom:')?180:140;}
export function moveColumn(columns:string[],id:string,direction:number){const next=[...columns],from=next.indexOf(id),to=from+direction;if(from<0||to<0||to>=next.length)return next;[next[from],next[to]]=[next[to],next[from]];return next;}
