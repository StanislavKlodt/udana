import {timeTrackingCommandSchema,type TimeTrackingCommand,type TimeEntry,type WorkSession,type TimeEstimate} from './time-tracking';
export type TimeTaskReply={accountId:string;now:string;session:WorkSession|null;estimate:TimeEstimate;entries:TimeEntry[];next:string|null;own:{actualMilliseconds:number;estimatedMinutes:number};rollup:{actualMilliseconds:number;estimatedMinutes:number}};
export type TimeReply=Partial<TimeTaskReply>&{accountId:string;now:string;entry?:TimeEntry};
export class TimeRequestError extends Error{constructor(message:string,readonly status:number,readonly accountChanged=false){super(message);}}
export type TimeTransport=(input?:TimeTrackingCommand,task?:string,after?:string)=>Promise<TimeReply>;
type Storage={getItem:(key:string)=>string|null;setItem:(key:string,value:string)=>void;removeItem:(key:string)=>void};
type Snapshot={session:WorkSession|null;now:string|null;receivedAt:number;loading:boolean;busy:boolean;error:string;pending:TimeTrackingCommand|null;lastAcknowledged?:string};
export class WorkTimeClient{
 private snapshot:Snapshot={session:null,now:null,receivedAt:0,loading:true,busy:false,error:'',pending:null};private listeners=new Set<()=>void>();private revision=0;private flight:Promise<void>|null=null;
 constructor(readonly account:string,private transport:TimeTransport,private storage?:Storage){}
 subscribe=(listener:()=>void)=>{this.listeners.add(listener);return()=>{this.listeners.delete(listener);};};getSnapshot=()=>this.snapshot;
 private publish(patch:Partial<Snapshot>){this.snapshot={...this.snapshot,...patch};this.listeners.forEach(l=>l());}
 private key(){return 'work-time-pending:'+this.account;}
 private saved(v:TimeTrackingCommand|null){try{if(v)this.storage?.setItem(this.key(),JSON.stringify(v));else this.storage?.removeItem(this.key());}catch{}this.publish({pending:v});}
 restore(){try{const raw=this.storage?.getItem(this.key());if(raw){const parsed=timeTrackingCommandSchema.safeParse(JSON.parse(raw));if(parsed.success)this.publish({pending:parsed.data});else this.storage?.removeItem(this.key());}}catch{}}
 private check(reply:TimeReply){if(reply.accountId!==this.account)throw new TimeRequestError('Вход в аккаунт изменился. Откройте Udana заново.',409,true);if(!Number.isFinite(Date.parse(reply.now)))throw Error('Ответ учёта времени не подтверждён.');}
 async refresh(){if(this.flight)return this.flight;const revision=this.revision;this.flight=(async()=>{try{const reply=await this.transport();this.check(reply);if(reply.session===undefined)throw Error('Не удалось прочитать секундомер.');if(revision!==this.revision)return;this.publish({session:reply.session,now:reply.now,receivedAt:Date.now(),loading:false,error:''});}catch(e){if(revision===this.revision)this.publish({loading:false,error:e instanceof Error?e.message:'Учёт времени недоступен.'});}finally{this.flight=null;}})();return this.flight;}
 async readTask(task:string,after?:string){const reply=await this.transport(undefined,task,after);this.check(reply);if(!reply.estimate||!Array.isArray(reply.entries)||!reply.own||!reply.rollup||reply.next===undefined)throw Error('Журнал времени не удалось загрузить.');return reply as TimeTaskReply;}
 async execute(input:TimeTrackingCommand){
  if(this.snapshot.busy)throw Error('Дождитесь завершения предыдущего действия.');const v=timeTrackingCommandSchema.parse(input);
  if(this.snapshot.pending&&JSON.stringify(this.snapshot.pending)!==JSON.stringify(v))throw Error('Сначала подтвердите предыдущее действие кнопкой «Повторить».');
  this.revision++;this.saved(v);this.publish({busy:true,error:''});
  try{const reply=await this.transport(v);this.check(reply);if(v.operation==='journal.save'? !Array.isArray(reply.entries)||reply.entries.length!==v.changes.length:!reply.entry&&!reply.estimate&&!reply.session)throw Error('Действие не подтверждено.');this.saved(null);this.publish({lastAcknowledged:v.requestId});this.revision++;if(this.flight)await this.flight;await this.refresh();return reply;}
  catch(e){if(e instanceof TimeRequestError&&e.status>=400&&e.status<500&&e.status!==401&&e.status!==403&&!e.accountChanged)this.saved(null);if(this.flight)await this.flight;await this.refresh();this.publish({error:e instanceof Error?e.message:'Не удалось подтвердить действие.'});throw e;}
  finally{this.publish({busy:false});}
 }
 retry(){if(!this.snapshot.pending)throw Error('Нет неподтверждённого действия.');return this.execute(this.snapshot.pending);}
}
