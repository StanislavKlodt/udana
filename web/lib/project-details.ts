import type {ProjectDetails,ProjectMessage} from './work-types';
import {emptyProjectDetails} from './workspace-views';
import {asanaMembers} from './asana-members';
export function readProjectDetails(sources:{object_id:string;payload:string}[],settings:{key:string;value:string}[],map:{source_id:string;member_id:string}[]){
 const projectDetails:Record<string,ProjectDetails>={},projectMessages:ProjectMessage[]=[];const member=asanaMembers(map);
 for(const source of sources){try{const raw=JSON.parse(source.payload),p=raw.project||raw.data||raw;projectDetails[source.object_id]={...emptyProjectDetails,owner:member(p.owner?.gid)||null,members:[...new Set((p.members||[]).map((m:{gid:string})=>member(m.gid)).filter(Boolean))] as string[],due:p.due_on||null,status:({green:'on_track',yellow:'at_risk',red:'off_track',blue:'on_hold',on_track:'on_track',at_risk:'at_risk',off_track:'off_track',on_hold:'on_hold',complete:'complete'} as Record<string,ProjectDetails['status']>)[p.current_status?.color]||'none'};}catch{}}
 for(const row of settings){try{if(row.key.startsWith('project:'))projectDetails[row.key.slice(8)]={...emptyProjectDetails,...projectDetails[row.key.slice(8)],...JSON.parse(row.value)};else if(row.key.startsWith('project-message:'))projectMessages.push(JSON.parse(row.value));}catch{}}
 return {projectDetails,projectMessages:projectMessages.sort((a,b)=>b.created.localeCompare(a.created))};
}
