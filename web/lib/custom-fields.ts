import type {CustomField,CustomValue} from './work-types';
import {fieldDefinitionSchema,nativeFieldsSchema} from './field-definition';
type SourceField={gid:string;id_prefix?:string|null;representation_type?:string;name?:string;description?:string;is_global_to_workspace?:boolean;resource_subtype?:string;type?:string;is_value_read_only?:boolean;is_formula_field?:boolean;precision?:number;format?:string;currency_code?:string;custom_label?:string;custom_label_position?:string;enum_options?:{gid:string;name:string;color?:string;enabled?:boolean}[];multi_enum_values?:{gid:string}[];enum_value?:{gid:string}|null;number_value?:number|null;text_value?:string|null;date_value?:{date:string}|null;display_value?:string|null;people_value?:{gid:string;name?:string}[]};
type Source={object_id:string;payload:string};type Setting={key:string;value:string};
function decode(value:string){try{return JSON.parse(value);}catch{return undefined;}}
export function readFieldState(sources:Source[],settings:Setting[]){
 const projectFields=importedProjectFields(sources),fieldVersions:Record<string,number>={};
 for(const row of settings)if(row.key.startsWith('project-fields:')){const parsed=nativeFieldsSchema.safeParse(decode(row.value));if(parsed.success)projectFields[row.key.slice(15)]=parsed.data;}
 const definitions=new Map(Object.values(projectFields).flat().map(f=>[f.id,f]));
 for(const row of settings)if(row.key.startsWith('field-definition:')){const parsed=fieldDefinitionSchema.safeParse(decode(row.value));if(parsed.success&&parsed.data.id===row.key.slice(17))definitions.set(parsed.data.id,parsed.data);}
 for(const [pid,fields] of Object.entries(projectFields))projectFields[pid]=fields.map(f=>definitions.get(f.id)||f);
 for(const row of settings)if(row.key.startsWith('project-field-version:')){const parsed=decode(row.value);if(Number.isSafeInteger(parsed)&&parsed>=0)fieldVersions[row.key.slice(22)]=parsed;}
 return {projectFields,fieldDefinitions:[...definitions.values()],fieldLibrary:[...definitions.values()].filter(f=>f.library),fieldVersions};
}
export function readProjectFields(sources:{object_id:string;payload:string}[],settings:{key:string;value:string}[]){
 return readFieldState(sources,settings).projectFields;
}
export function importedProjectFields(sources:{object_id:string;payload:string}[]){
 const result:Record<string,CustomField[]>={};for(const row of sources){try{const envelope=JSON.parse(row.payload),p=envelope.project||envelope;result[row.object_id]=(p.custom_field_settings||[]).map((s:{custom_field:SourceField})=>s.custom_field).filter(Boolean).map((f:SourceField)=>({id:String(f.gid),name:String(f.name||''),type:f.id_prefix||f.representation_type==='custom_id'?'custom_id':f.resource_subtype||f.type||'text',readOnly:!!(f.id_prefix||f.representation_type==='custom_id'||f.is_value_read_only||f.is_formula_field),...(f.id_prefix?{idPrefix:f.id_prefix.toUpperCase(),library:true}:{}),options:(f.enum_options||[]).map(o=>({id:String(o.gid),name:o.name,color:o.color,...(o.enabled===false?{enabled:false}:{})})),...(f.description?{description:f.description}:{}),...(!f.id_prefix&&f.is_global_to_workspace!==undefined?{library:f.is_global_to_workspace}:{}),...(!f.id_prefix&&f.precision!==undefined?{numberFormat:{style:f.format==='percentage'?'percentage':f.format==='currency'?'currency':f.format==='custom'?'custom':f.format==='none'?'none':'number',precision:f.precision,currency:f.currency_code,label:f.custom_label,position:f.custom_label_position==='prefix'?'prefix':'suffix'}}:{})}));}catch{result[row.object_id]=[];}}
 return result;
}
export function importedCustomValues(task:{custom_fields?:SourceField[]},member:(gid:string)=>string|undefined=gid=>"asana-"+gid):Record<string,CustomValue>{
 return Object.fromEntries((task.custom_fields||[]).map(f=>[String(f.gid),f.resource_subtype==='people'?f.people_value===undefined?f.display_value??null:Array.from(new Set((f.people_value||[]).map(v=>member(String(v.gid))||'asana-'+v.gid))):f.resource_subtype==='multi_enum'?(f.multi_enum_values||[]).map(v=>String(v.gid)):f.resource_subtype==='enum'?f.enum_value?.gid||null:f.number_value??f.text_value??f.date_value?.date??f.display_value??null]));
}
