export type CsvJobState='queued'|'running'|'completed'|'failed'|'cancelled';
export type CsvJobKind='tasks'|'time';
export type CsvJob={id:string;state:CsvJobState;processed:number;total:number|null;attempts:number;error?:string;errorStatus?:number};
export type CsvJobStatus={accountId:string;done:boolean;job?:CsvJob;result?:{viewSettings:unknown};error?:string};
export const activeCsvJob=(job:CsvJob|null|undefined)=>!!job&&['queued','running'].includes(job.state);
