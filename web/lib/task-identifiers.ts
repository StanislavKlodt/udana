import type {CustomField,WorkData} from './work-types';

export function taskIdFields(data:Pick<WorkData,'projectFields'|'fieldDefinitions'>):CustomField[]{
 return [...new Map([...Object.values(data.projectFields||{}).flat(),...data.fieldDefinitions||[]].filter(f=>f.type==='custom_id').map(f=>[f.id,f])).values()];
}
export function taskIdentifiers(data:Pick<WorkData,'projectFields'|'fieldDefinitions'|'taskDetails'>,task:string){
 const values=data.taskDetails?.[task]?.customValues||{};
 return taskIdFields(data).flatMap(f=>typeof values[f.id]==='string'&&values[f.id]?String(values[f.id]):[]);
}
export function matchesTaskIdentifier(data:Pick<WorkData,'projectFields'|'fieldDefinitions'|'taskDetails'>,task:string,query:string){
 const text=query.trim().toLocaleLowerCase();return !!text&&taskIdentifiers(data,task).some(id=>id.toLocaleLowerCase().includes(text));
}
export function taskIdentifierIndex(data:Pick<WorkData,'projectFields'|'fieldDefinitions'|'taskDetails'>){
 const fields=taskIdFields(data),result=new Map<string,string[]>();if(!fields.length)return result;
 for(const [task,detail] of Object.entries(data.taskDetails||{})){
  const values=fields.flatMap(f=>typeof detail.customValues?.[f.id]==='string'&&detail.customValues[f.id]?String(detail.customValues[f.id]):[]);
  if(values.length)result.set(task,values);
 }
 return result;
}
