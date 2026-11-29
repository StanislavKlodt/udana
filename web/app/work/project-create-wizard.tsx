'use client';
import {useRef,useState} from 'react';
import {ArrowLeft,X,Users} from 'lucide-react';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {recommendedProjectViews,type ProjectView} from '@/lib/project-views';
import type {Command,WorkData} from '@/lib/work-types';
import {ProjectViewsPicker} from './project-views-picker';
import {ProjectTemplateGallery} from './project-template-gallery';
import {ProjectCreationPreview} from './project-creation-preview';
import {ProjectCsvImport} from './project-csv-import';
import {readNewProjectCsvRecovery} from '@/lib/csv-import-recovery';
import type {CsvNewProject} from '@/lib/project-create-schema';

export function ProjectCreateWizard({data,command,close,done,csvCreated}:{data:WorkData;command:Command;close:()=>void;done:(id:string,view?:'list'|'board'|'timeline'|'calendar')=>void;csvCreated:(id:string,settings:unknown)=>Promise<void>}){
 const [step,setStep]=useState<'gallery'|'name'|'views'|'csv-name'|'csv-file'>('gallery'),[name,setName]=useState(''),[views,setViews]=useState<ProjectView[]>(()=>[...recommendedProjectViews]),[id]=useState(()=>crypto.randomUUID());
 const [csvProject,setCsvProject]=useState<{id:string;spec:CsvNewProject}|null>(null),[csvFile,setCsvFile]=useState<File>(),picker=useRef<HTMLInputElement>(null),csvRecoveryKey='work.csv-new-project.v1:'+data.me.id;
 const [saving,setSaving]=useState(false),[error,setError]=useState(''),[submittedState,setSubmittedState]=useState(false);
 const flight=useRef(false),galleryFlight=useRef(false),submitted=useRef<Record<string,unknown>|null>(null);
 const frozen=saving||submittedState;
 const beginCsv=()=>{try{const recovery=readNewProjectCsvRecovery(sessionStorage.getItem(csvRecoveryKey),data.me.id);if(recovery?.input.newProject){setCsvProject({id:recovery.input.project,spec:recovery.input.newProject});setCsvFile(undefined);setStep('csv-file');return;}}catch{}setStep('csv-name');};
 const submit=async()=>{if(flight.current||!name.trim())return;flight.current=true;setSaving(true);setSubmittedState(true);setError('');
  submitted.current||={id,name:name.trim(),description:'',color:'#bf96e4',enabledViews:views,structure:'blank'};
  try{const result=await command('project.create',submitted.current);done(result.id);}
  catch(e){setError(e instanceof Error?e.message:'Не удалось создать проект.');}
  finally{flight.current=false;setSaving(false);}
 };
 if(step==='csv-file'&&csvProject)return <ProjectCsvImport key={csvProject.id} project={{id:csvProject.id,...csvProject.spec,archived:0}} data={data} close={close} back={()=>{setName(csvProject.spec.name);setStep('csv-name');}} imported={settings=>csvCreated(csvProject.id,settings)} newProject={csvProject.spec} initialFile={csvFile} recoveryKey={csvRecoveryKey}/>;
 return <Dialog open onOpenChange={open=>{if(!open&&!flight.current&&!galleryFlight.current)close();}}><DialogContent className="project-create-dialog" showCloseButton={false} onEscapeKeyDown={e=>{if(flight.current||galleryFlight.current)e.preventDefault();}} onInteractOutside={e=>e.preventDefault()}><DialogDescription className="sr-only">Название проекта, общий доступ команды и выбор представлений. Проект сохраняется после последнего шага.</DialogDescription>{step!=='gallery'&&<div className="project-create-navigation"><button type="button" aria-label="Назад" disabled={frozen} onClick={()=>step==='views'?setStep('name'):setStep('gallery')}><ArrowLeft size={22}/></button><button type="button" aria-label="Закрыть создание проекта" disabled={saving} onClick={close}><X size={22}/></button></div>}
 {step==='gallery'?<ProjectTemplateGallery importCsv={beginCsv} data={data} command={command} blank={()=>setStep('name')} done={done} close={close} onBusy={busy=>{galleryFlight.current=busy;}}/>
 :step==='csv-name'?<div className="project-create-first"><div className="project-create-basics">
  <DialogTitle>Для начала расскажите о своём проекте</DialogTitle>
  <label>Название проекта<input autoFocus required aria-label="Название импортируемого проекта" maxLength={300} value={name} onChange={e=>setName(e.target.value)}/></label>
  <label>Доступ к проекту<span className="project-create-access"><Users size={16}/>Вся команда</span></label>
  <p className="project-create-access-note">Проект и задачи появятся после подтверждения предпросмотра.</p>
  <input ref={picker} type="file" accept=".csv,text/csv" aria-label="Файл нового проекта" className="project-csv-file-input" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(!file||!name.trim())return;setCsvFile(file);setCsvProject({id:crypto.randomUUID(),spec:{name:name.trim(),description:'',color:'#bf96e4',enabledViews:[...recommendedProjectViews]}});setStep('csv-file');}}/>
  <button type="button" className="primary" disabled={!name.trim()} onClick={()=>picker.current?.click()}>Выбрать файл для импорта</button>
 </div><ProjectCreationPreview name={name}/></div>
 :step==='name'?<div className="project-create-first"><form className="project-create-basics" onSubmit={e=>{e.preventDefault();if(name.trim())setStep('views');}}><DialogTitle>Новый проект</DialogTitle><label>Название проекта<input autoFocus required aria-label="Название проекта" maxLength={300} value={name} disabled={frozen} onChange={e=>setName(e.target.value)}/></label><label>Доступ к проекту<span className="project-create-access"><Users size={16}/>Вся команда</span></label><p className="project-create-access-note">Все участники вашего Udana смогут найти и открыть этот проект.</p><button className="primary" disabled={!name.trim()||frozen}>Продолжить</button></form><ProjectCreationPreview name={name}/></div>
 :<form className="project-create-views" onSubmit={e=>{e.preventDefault();void submit();}}><DialogTitle>Выберите представления для проекта</DialogTitle><ProjectViewsPicker value={views} onChange={setViews} disabled={frozen}/>{error&&<div className="project-create-error" role="alert">{error}<p>Повтор отправит тот же запрос, чтобы не создать второй проект.</p></div>}<footer><button type="button" className="outline-button" disabled={frozen} onClick={()=>setStep('name')}>Назад</button><button className="primary" disabled={saving}>{saving?'Создаём проект…':error?'Повторить создание':'Создать проект'}</button></footer></form>}
 </DialogContent></Dialog>;
}
