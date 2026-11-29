import {mkdir,rename,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {runCsvRuntime,type CsvRuntimeStatus} from '../lib/csv-jobs-runtime';
const connectionString=process.env.DATABASE_URL;if(!connectionString)throw Error('DATABASE_URL is required');
const controller=new AbortController();for(const signal of ['SIGTERM','SIGINT'] as const)process.once(signal,()=>controller.abort());
const directory=process.env.WORK_CSV_STATUS_DIR||'/run/work-csv';
async function onStatus(status:CsvRuntimeStatus){await mkdir(directory,{recursive:true,mode:0o700});const temporary=join(directory,`status-${process.pid}.tmp`);await writeFile(temporary,JSON.stringify(status)+'\n',{mode:0o600});await rename(temporary,join(directory,'status.json'));}
runCsvRuntime({connectionString,signal:controller.signal,intervalMs:Number(process.env.WORK_CSV_POLL_MS||1000),ca:process.env.DATABASE_CA_CERT,onStatus,onLog:message=>console.log(new Date().toISOString(),message)}).catch(()=>{console.error('CSV worker stopped unexpectedly');process.exitCode=1;});
