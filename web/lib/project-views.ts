import {z} from 'zod';

export const projectViewDefinitions=[
 {id:'overview',name:'Обзор',description:'Сведения о проекте, роли и основные ресурсы',group:'recommended'},
 {id:'list',name:'Список',description:'Задачи в таблице с полями, фильтрами и группировками',group:'recommended'},
 {id:'board',name:'Доска',description:'Задачи в колонках Kanban',group:'recommended'},
 {id:'timeline',name:'Хронология',description:'Работа и сроки на временной шкале',group:'recommended'},
 {id:'dashboard',name:'Панель мониторинга',description:'Диаграммы и показатели проекта',group:'recommended'},
 {id:'gantt',name:'Диаграмма Ганта',description:'Сроки и зависимости между задачами',group:'popular'},
 {id:'calendar',name:'Календарь',description:'Планирование работы по неделям и месяцам',group:'popular'},
 {id:'files',name:'Файлы',description:'Все вложения в задачах проекта',group:'other'},
 {id:'messages',name:'Сообщения',description:'Новости и обновления для команды',group:'other'},
] as const;
export type ProjectView=typeof projectViewDefinitions[number]['id'];
export const projectViewSchema=z.enum(['overview','list','board','timeline','dashboard','gantt','calendar','files','messages']);
export const projectViewsSchema=z.array(projectViewSchema).min(1).max(9)
 .refine(views=>views.includes('list'),'В проекте должен остаться Список.')
 .refine(views=>new Set(views).size===views.length,'Представления не должны повторяться.')
 .transform(views=>projectViewDefinitions.map(v=>v.id).filter(id=>views.includes(id)));
export const recommendedProjectViews:ProjectView[]=['overview','list','board','timeline','dashboard'];
// Imported and previously created projects retain all their existing tabs and order.
const legacyProjectViews:ProjectView[]=['overview','list','board','calendar','timeline','gantt','dashboard','files','messages'];
export function visibleProjectViews(details?:{enabledViews?:ProjectView[]}){
 if(details?.enabledViews===undefined)return legacyProjectViews;
 const parsed=projectViewsSchema.safeParse(details.enabledViews);
 return parsed.success?parsed.data:legacyProjectViews;
}
