import {z} from 'zod';
export const formQuestionTypes=['text','paragraph','number','single','multi','date','email','attachment','heading'] as const;
export const formTypeLabels:Record<typeof formQuestionTypes[number],string>={text:'Одна строка',paragraph:'Абзац',number:'Число',single:'Один вариант',multi:'Несколько вариантов',date:'Дата',email:'Email',attachment:'Вложение',heading:'Заголовок'};
const uuid=z.string().uuid(),date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>!isNaN(Date.parse(s))&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s);
export const formQuestionSchema=z.object({id:uuid,type:z.enum(formQuestionTypes),label:z.string().trim().min(1).max(300),description:z.string().max(2000).default(''),required:z.boolean().default(false),options:z.array(z.object({id:z.string().min(1).max(200),label:z.string().trim().min(1).max(300)})).max(100).default([]),mapping:z.string().max(250).nullable().default(null),dateRange:z.boolean().default(false),multiple:z.boolean().default(false),condition:z.object({question:uuid,option:z.string().min(1).max(200)}).nullable().default(null)}).strict();
export const formDefinitionSchema=z.object({name:z.string().trim().min(1).max(300),description:z.string().max(10000).default(''),questions:z.array(formQuestionSchema).min(1).max(60),settings:z.object({section:z.string().min(1).max(200),assignee:z.string().min(1).max(200).nullable().default(null),titleQuestion:uuid.nullable().default(null),copyAnswers:z.boolean().default(true),addCollaborator:z.boolean().default(true),access:z.enum(['team','public']).default('team'),confirmation:z.string().trim().min(1).max(2000).default('Спасибо! Ваша заявка получена.'),another:z.boolean().default(true)}).strict()}).strict().superRefine((v,ctx)=>{
 const seen=new Map<string,FormQuestion>();const targets=new Set<string>();
 for(const q of v.questions){
  const bad=(message:string)=>ctx.addIssue({code:'custom',message,path:['questions',q.id]});
  if(seen.has(q.id))bad('Вопрос повторяется.');
  if(['single','multi'].includes(q.type)&&(!q.options.length||new Set(q.options.map(o=>o.id)).size!==q.options.length))bad('Добавьте неповторяющиеся варианты ответа.');
  if(q.type==='heading'&&(q.required||q.mapping))bad('Заголовок не является вопросом.');
  if(q.dateRange&&q.type!=='date')bad('Диапазон доступен только для даты.');
  if(q.mapping){if(targets.has(q.mapping))bad('Поле уже связано с другим вопросом.');targets.add(q.mapping);if(q.mapping==='due'&&q.type!=='date')bad('Срок связан только с вопросом даты.');}
  if(q.condition){const parent=seen.get(q.condition.question);if(!parent||!['single','multi'].includes(parent.type)||!parent.options.some(o=>o.id===q.condition!.option))bad('Ветвление должно ссылаться на вариант предыдущего вопроса.');let p=parent,depth=1;while(p?.condition){depth++;p=seen.get(p.condition.question);}if(depth>5)bad('Допускается пять уровней ветвления.');}
  seen.set(q.id,q);
 }
 if(v.settings.titleQuestion&&!v.questions.some(q=>q.id===v.settings.titleQuestion&&['text','paragraph','email'].includes(q.type)))ctx.addIssue({code:'custom',message:'Выберите текстовый вопрос для названия задачи.'});
});
export type FormQuestion=z.infer<typeof formQuestionSchema>;
export type FormDefinition=z.infer<typeof formDefinitionSchema>;
export type ProjectForm={id:string;projectId:string;owner:string;version:number;definition:FormDefinition;published:FormDefinition|null;publishedVersion:number|null;slug:string;enabled:boolean;deleted:boolean;updated:string};
export type FormFile={name:string;data:string};
export const formAnswerSchema=z.union([z.string().max(10000),z.number().finite(),z.array(z.string().max(200)).max(100),z.object({start:date,end:date}).strict(),z.array(z.object({name:z.string().trim().min(1).max(200),data:z.string().max(2796204).regex(/^[A-Za-z0-9+/]*={0,2}$/)}).strict()).max(3),z.null()]);
export type FormAnswer=z.infer<typeof formAnswerSchema>;
export function visibleFormQuestions(questions:FormQuestion[],answers:Record<string,FormAnswer>){const visible=new Set<string>();return questions.filter(q=>{const c=q.condition,a=c?answers[c.question]:null;const show=!c||visible.has(c.question)&&(a===c.option||Array.isArray(a)&&a.includes(c.option as never));if(show)visible.add(q.id);return show;});}
export function newFormDefinition(name:string,section:string):FormDefinition{return {name,description:'',questions:[{id:crypto.randomUUID(),type:'text',label:'Имя',description:'',required:true,options:[],mapping:null,dateRange:false,multiple:false,condition:null},{id:crypto.randomUUID(),type:'email',label:'Email',description:'',required:true,options:[],mapping:null,dateRange:false,multiple:false,condition:null}],settings:{section,assignee:null,titleQuestion:null,copyAnswers:true,addCollaborator:true,access:'team',confirmation:'Спасибо! Ваша заявка получена.',another:true}};}
