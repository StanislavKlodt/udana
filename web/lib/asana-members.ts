type MemberMapping={source_id:string;member_id:string};

/** Accept both raw Asana gids and the prefixed ids used by the importer. */
export function asanaMembers(mapping:MemberMapping[]){
 const members=new Map(mapping.map(m=>[m.source_id,m.member_id]));
 return (gid:string|null|undefined)=>{
  if(!gid)return undefined;
  return members.get(gid)||members.get(gid.startsWith('asana-')?gid.slice(6):'asana-'+gid);
 };
}
