export const dependencyTypes=['FS','FF','SS','SF'] as const;
export type DependencyType=typeof dependencyTypes[number];
export type DependencyEdge={task_id:string;depends_on:string;type?:DependencyType;version?:number};
export const dependencyChoices:[DependencyType,string][]=[['FS','Окончание → начало'],['FF','Окончание → окончание'],['SS','Начало → начало'],['SF','Начало → окончание']];
export const dependencyLabel=(type?:DependencyType)=>dependencyChoices.find(([id])=>id===(type||'FS'))![1];
export function dependencyEndpoints(type:DependencyType='FS'){
 return {source:type[0]==='S'?'start':'due',target:type[1]==='S'?'start':'due',gap:type==='FS'?1:0} as const;
}
