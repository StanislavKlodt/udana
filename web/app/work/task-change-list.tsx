'use client';
import type {TaskChange,WorkData} from '@/lib/work-types';
import {customLabel} from '@/lib/custom-field-values';
import type {CustomValue} from '@/lib/work-types';
const labels:Record<string,string>={title:'Название',description:'Описание',descriptionHtml:'Описание и оформление',assignee:'Исполнитель',due:'Срок выполнения',start:'Начало',dueTime:'Время окончания',startTime:'Время начала',timeZone:'Часовой пояс',completed:'Состояние',priority:'Приоритет',tags:'Теги',parent_id:'Родительская задача',deleted:'Корзина',repeat:'Повторение',repeatRule:'Правило повторения',kind:'Тип задачи',approval:'Согласование',collaborators:'Участники',customValues:'Поля проекта',mergedInto:'Основная задача',mergedFrom:'Объединённые дубликаты'};
export function TaskChangeList({changes,data}:{changes:TaskChange[];data:WorkData}){
 function value(field:string,v:unknown):string{
  if(v===null||v===undefined||v==='')return 'Не задано';
  if(field==='assignee')return data.members.find(m=>m.id===v)?.name||String(v);
  if(field==='collaborators'&&Array.isArray(v))return v.map(id=>data.members.find(m=>m.id===id)?.name||id).join(', ')||'Нет участников';
  if(field==='parent_id'||field==='mergedInto')return data.tasks.find(t=>t.id===v)?.title||String(v);
  if(field==='mergedFrom'&&Array.isArray(v))return v.map(id=>data.tasks.find(t=>t.id===id)?.title||id).join(', ')||'Нет дубликатов';
  if(field==='completed')return v?'Завершена':'В работе';
  if(field==='deleted')return v?'В корзине':'В работе';
  if(field==='descriptionHtml')return String(v).replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()||'Пустое описание';
  if(field==='customValues'&&typeof v==='object'){const definitions=new Map([...Object.values(data.projectFields||{}).flat(),...(data.fieldLibrary||[])].map(f=>[f.id,f]));return Object.entries(v).map(([key,val])=>{const f=definitions.get(key);return (f?.name||key)+': '+(f?customLabel(f,val as CustomValue,data)||'Не задано':String(val??'Не задано'));}).join('; ');}
  if(typeof v==='object')return JSON.stringify(v);
  return ({none:'Не повторять',daily:'Ежедневно',weekly:'Еженедельно',monthly:'Ежемесячно',yearly:'Ежегодно',periodic:'Периодически',custom:'Настроенный повтор',low:'Низкий',normal:'Обычный',high:'Высокий',default_task:'Задача',milestone:'Этап',approval:'Согласование',pending:'Ожидает',approved:'Согласовано',changes:'Нужны правки',rejected:'Отклонено'} as Record<string,string>)[String(v)]||String(v);
 }
 return <details className="task-change-details"><summary>Изменения · {changes.length}</summary><dl>{changes.map((c,i)=><div key={i}><dt>{labels[c.field]||c.field}</dt><dd><span>{value(c.field,c.before)}</span><span aria-label="изменено на"> → </span><strong>{value(c.field,c.after)}</strong></dd></div>)}</dl></details>;
}
