import type {WorkData,Project} from './work-types';
import type {ViewSettings} from './view-settings';
import {dateOffset} from './view-settings';
import {availableFields} from './custom-field-values';
export function taskCreateContext(groupId:string,group:string,data:WorkData,today:string,project?:Project,settings?:ViewSettings){
 const result:Record<string,unknown>={};const parts=groupId.split('/');
 const apply=(field:string,key:string)=>{
  if(field.startsWith('custom:')){const id=field.slice(7),definition=availableFields(data,project?.id).find(f=>f.id===id),prefix='cf:'+encodeURIComponent(id)+':';if(definition&&!definition.readOnly&&key.startsWith(prefix)){const value=decodeURIComponent(key.slice(prefix.length));if(definition.type==='people'&&value&&!data.members.some(m=>m.id===value))return;result.customValues={...(result.customValues as object||{}),[id]:!value?null:definition.type==='number'?Number(value):['multi_enum','people'].includes(definition.type)?[value]:value};}}
  if(field==='sections'&&project&&data.sections.some(s=>s.id===key&&s.project_id===project.id))result.section_id=key;
  if(field==='assignee')result.assignee=key==='none'?null:key;
  if(field==='project')result.project_id=key==='no-project'?null:key;
  if(field==='priority')result.priority=key;
  if(field==='due'||field==='start'){const offsets:Record<string,number>={earlier:-8,'last-seven':-2,yesterday:-1,today:0,tomorrow:1,'next-seven':2,later:8};result[field]=key==='no-due'?null:key in offsets?dateOffset(today,offsets[key]):null;}
 };
 apply(group,parts[0]);if(parts[1]&&settings)apply(settings.subgroup,parts[1]);return result;
}
