'use client';
import type {CsvJob} from '@/lib/csv-jobs';
export function CsvJobProgress({job,cancel,busy,journal=false}:{job:CsvJob;cancel:()=>void;busy:boolean;journal?:boolean}){
 if(!['queued','running'].includes(job.state))return null;
 const saving=job.total!==null&&job.processed>=job.total;
 return <section className="csv-job-progress" role="status" aria-live="polite"><strong>{job.state==='queued'?'Импорт в очереди':saving?'Сохраняем и проверяем результат':'Импорт выполняется на сервере'}</strong>
 <progress aria-label={journal?'Ход импорта журнала':'Ход импорта задач'} max={job.total||1} {...(job.total===null?{}:{value:job.processed})}/>
 <p>{job.total===null?'Подготавливаем и проверяем данные.':`Подготовлено ${journal?'записей':'задач'}: ${job.processed} из ${job.total}.`}</p><p>Можно закрыть окно и продолжать работу. {journal?'Записи':'Задачи'} появятся после успешного завершения всей загрузки.</p>
 {job.attempts>1&&<p>Обработка возобновлена после прерывания. Повтор не создаёт копии {journal?'записей':'задач'}.</p>}
 {job.state==='queued'&&<button type="button" className="outline-button" disabled={busy} onClick={cancel}>Отменить импорт</button>}</section>;
}
