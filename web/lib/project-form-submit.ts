import {z} from 'zod';
import {createHash} from 'node:crypto';
import {database,WorkError,recordActivity} from './work-server';
import {taskCreateInTransaction} from './task-card-server';
import {decodeForm,validateFormDefinition} from './project-form-server';
import {formAnswerSchema,visibleFormQuestions,type FormAnswer,type FormDefinition,type FormFile} from './project-form-types';
export function stableFormJSON(v:unknown):string{if(Array.isArray(v))return '['+v.map(stableFormJSON).join(',')+']';if(v&&typeof v==='object')return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stableFormJSON((v as Record<string,unknown>)[k])).join(',')+'}';return JSON.stringify(v);}
const submissionSchema=z.object({id:z.string().uuid(),version:z.number().int().positive(),answers:z.record(formAnswerSchema).refine(v=>Object.keys(v).length<=60),website:z.string().max(300).default('')}).strict();
function answerText(answer:FormAnswer,q:FormDefinition['questions'][number]){if(answer===null)return '';if(Array.isArray(answer))return q.type==='attachment'?(answer as FormFile[]).map(f=>f.name).join(', '):(answer as string[]).map(v=>q.options.find(o=>o.id===v)?.label||v).join(', ');if(typeof answer==='object')return answer.start+' — '+answer.end;return q.options.find(o=>o.id===answer)?.label||String(answer);}
function validateAnswers(d:FormDefinition,input:Record<string,FormAnswer>){
 if(Object.keys(input).some(id=>!d.questions.some(q=>q.id===id)))throw new WorkError('Вопросы формы изменились. Обновите форму.',409);
 const visible=visibleFormQuestions(d.questions,input),answers:Record<string,FormAnswer>={},files:FormFile[]=[],values:Record<string,FormAnswer>={};let due:string|null=null,start:string|null=null,title=d.name;
 for(const q of visible){if(q.type==='heading')continue;const a=input[q.id]??null,empty=a===null||typeof a==='string'&&!a.trim()||Array.isArray(a)&&!a.length;
  if(empty){if(q.required)throw new WorkError('Заполните «'+q.label+'».');continue;}
  let valid=true;
  if(['text','paragraph','email'].includes(q.type)){valid=typeof a==='string'&&a.length<=(q.type==='paragraph'?10000:3000);if(q.type==='email')valid=valid&&z.string().email().safeParse(a).success;}
  else if(q.type==='number')valid=typeof a==='number'&&Number.isFinite(a);
  else if(q.type==='single')valid=typeof a==='string'&&q.options.some(o=>o.id===a);
  else if(q.type==='multi')valid=Array.isArray(a)&&new Set<unknown>(a).size===a.length&&a.every(v=>typeof v==='string'&&q.options.some(o=>o.id===v));
  else if(q.type==='date'){const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>!isNaN(Date.parse(s))&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s);valid=q.dateRange?!!a&&typeof a==='object'&&!Array.isArray(a)&&'start' in a&&date.safeParse(a.start).success&&date.safeParse(a.end).success&&a.start<=a.end:date.safeParse(a).success;}
  else if(q.type==='attachment'){valid=Array.isArray(a)&&a.length<=(q.multiple?3:1)&&a.every(f=>!!f&&typeof f==='object'&&'name' in f&&'data' in f);if(valid)for(const f of a as FormFile[]){const bytes=Buffer.from(f.data,'base64');if(!bytes.length||bytes.length>2097152||bytes.toString('base64')!==f.data)throw new WorkError('Файл «'+f.name+'» пуст, повреждён или больше 2 МБ.');files.push(f);}}
  if(!valid)throw new WorkError('Проверьте ответ «'+q.label+'».');answers[q.id]=a;
  if(q.id===d.settings.titleQuestion)title=String(a).trim().slice(0,300);
  if(q.mapping==='due'){if(q.dateRange){const range=a as {start:string;end:string};start=range.start;due=range.end;}else due=String(a);}
  else if(q.mapping)values[q.mapping]=a;
 }
 if(files.length>3)throw new WorkError('Для одной заявки можно приложить до трёх файлов.');
 const description=d.settings.copyAnswers?visible.filter(q=>q.type!=='heading'&&answers[q.id]!==undefined).map(q=>q.label+'\n'+answerText(answers[q.id],q)).join('\n\n'):'';
 if(description.length>30000)throw new WorkError('Ответы слишком длинные для одной задачи. Сократите текст.');return {answers,files,values,due,start,title,description};
}
export async function submitProjectForm(slug:string,input:unknown,actor:string|null){
 const v=submissionSchema.parse(input);if(v.website)throw new WorkError('Запрос отклонён.',400);
 const signature=createHash('sha256').update(stableFormJSON({slug,...v,actor})).digest('hex');
 return database().transaction(async q=>{
  const row=(await q('SELECT f.* FROM work.project_forms f JOIN work.projects p ON p.id=f.project_id WHERE f.slug=$1 AND f.deleted=false AND p.archived=0 FOR SHARE OF f,p',[slug])).rows[0];if(!row)throw new WorkError('Форма недоступна.',404);const f=decodeForm(row);
  if(!f.published||!f.enabled)throw new WorkError('Приём заявок приостановлен.',404);const d=f.published;
  if(d.settings.access==='team'&&!actor)throw new WorkError('Войдите в Udana, чтобы заполнить эту форму.',401);
  await q('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['form-submit:'+v.id]);
  const receipt=(await q('SELECT signature,form_id FROM work.form_submissions WHERE id=$1',[v.id])).rows[0];if(receipt){if(receipt.signature!==signature||receipt.form_id!==f.id)throw new WorkError('Эта заявка уже отправлена с другими ответами.',409);return {received:true,confirmation:d.settings.confirmation,another:d.settings.another};}
  if(f.publishedVersion!==v.version)throw new WorkError('Форма обновлена. Сохраните свои ответы и откройте её заново.',409);
  const a=validateAnswers(d,v.answers);
  await q('SELECT pg_advisory_xact_lock_shared(73526505)',[]);
  await q('SELECT pg_advisory_xact_lock(73526503)',[]);await q('SELECT pg_advisory_xact_lock(73526504)',[]);
  await validateFormDefinition(q,d,f.projectId);
  const size=a.files.reduce((n,f)=>n+Buffer.from(f.data,'base64').length,0),total=Number((await q('SELECT COALESCE(SUM(size),0) AS n FROM work.task_files',[])).rows[0].n);
  if(total+size>100*1024*1024)throw new WorkError('Хранилище вложений заполнено. Обратитесь к администратору.',413);
  const author=actor||f.owner,created=new Date().toISOString();
  const task=await taskCreateInTransaction(q,{id:v.id,title:a.title,description:a.description,project_id:f.projectId,section_id:d.settings.section,assignee:d.settings.assignee,due:a.due,start:a.start,customValues:a.values,...(actor&&d.settings.addCollaborator?{collaborators:[actor]}:{})},author);
  if(!task.created)throw new WorkError('Этот идентификатор уже занят.',409);
  for(const file of a.files)await q('INSERT INTO work.task_files(id,task_id,author,name,data,size,created) VALUES($1,$2,$3,$4,$5,$6,$7)',[crypto.randomUUID(),task.id,author,file.name,file.data,Buffer.from(file.data,'base64').length,created]);
  const stored=Object.fromEntries(Object.entries(a.answers).map(([id,value])=>[id,Array.isArray(value)&&value.some(x=>x&&typeof x==='object'&&'data' in x)?(value as FormFile[]).map(x=>({name:x.name,size:Buffer.from(x.data,'base64').length})):value]));
  await q('INSERT INTO work.form_submissions(id,form_id,task_id,form_version,definition,answers,signature,actor,created) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[v.id,f.id,task.id,v.version,JSON.stringify(d),JSON.stringify(stored),signature,actor||'anonymous',created]);
  await recordActivity(q,task.id,author,'Получена заявка из формы «'+d.name+'»'+(actor?'':' (внешний отправитель)'));return {received:true,confirmation:d.settings.confirmation,another:d.settings.another};
 });
}
