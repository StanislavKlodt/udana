import {z} from 'zod';
export const projectCopyOptionsSchema=z.object({
 projectDescription:z.boolean().default(false),members:z.boolean().default(true),resources:z.boolean().default(true),
 tasks:z.boolean().default(true),assignee:z.boolean().default(false),description:z.boolean().default(true),
 dates:z.boolean().default(false),subtasks:z.boolean().default(true),projects:z.boolean().default(false),
 attachments:z.boolean().default(true),dependencies:z.boolean().default(true),collaborators:z.boolean().default(false),tags:z.boolean().default(true),
}).strict();
export type ProjectCopyOptions=z.infer<typeof projectCopyOptionsSchema>;
export const projectCopyChoices:[keyof ProjectCopyOptions,string][]=[['projectDescription','Описание проекта'],['members','Участники проекта'],['resources','Основные ресурсы']];
export const projectTaskCopyChoices:[keyof ProjectCopyOptions,string][]=[['tasks','Все задачи'],['assignee','Исполнитель'],['description','Описание'],['dates','Срок выполнения задачи'],['subtasks','Подзадачи'],['projects','Связанные проекты'],['attachments','Вложения'],['dependencies','Зависимые элементы'],['collaborators','Участники задач'],['tags','Теги']];
