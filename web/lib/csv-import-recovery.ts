import {z} from 'zod';
import {csvImportInputSchema} from './csv-import-schema';
export const csvRecoverySchema=z.object({version:z.literal(1),account:z.string().min(1),name:z.string().max(300),encoding:z.enum(['utf-8','windows-1251','utf-16le']),csvHash:z.string().regex(/^[a-f0-9]{64}$/),hash:z.string().regex(/^[a-f0-9]{64}$/),input:csvImportInputSchema.omit({csv:true})}).strict();
export type CsvRecovery=z.infer<typeof csvRecoverySchema>;
export function readCsvRecovery(text:string|null,account:string,project:string){try{const r=csvRecoverySchema.parse(JSON.parse(text||'null'));return r.account===account&&r.input.project===project?r:null;}catch{return null;}}
export function readNewProjectCsvRecovery(text:string|null,account:string){try{const r=csvRecoverySchema.parse(JSON.parse(text||'null'));return r.account===account&&r.input.newProject?r:null;}catch{return null;}}
export async function csvFileHash(text:string){const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');}
export function decodeCsvFile(bytes:ArrayBuffer,encoding:CsvRecovery['encoding'],limits={bytes:10_000_000,characters:5_000_000}){if(bytes.byteLength>limits.bytes)throw Error('Выберите файл меньше '+Math.round(limits.bytes/1_000_000)+' МБ.');const text=new TextDecoder(encoding,{fatal:true}).decode(bytes);if(text.length>limits.characters)throw Error('Файл содержит больше '+limits.characters+' символов.');return text;}
