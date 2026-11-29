import {patchTaskView} from './saved-task-views';
import {viewSettingsSchema,type ViewSettings} from './view-settings';

export type DeferredViewChanges={base:ViewSettings;patches:Partial<ViewSettings>[]};

// Rebase clicks made during loading on the server view, not on device defaults.
export function rebaseViewChanges(server:Record<string,ViewSettings>,overrides:Map<string,ViewSettings>,deferred:Map<string,DeferredViewChanges>){
 const views={...server},writes=new Map<string,ViewSettings>();
 for(const [key,value] of overrides)views[key]=value;
 for(const [key,{base,patches}] of deferred){
  let value=views[key]||base;
  for(const patch of patches)value=viewSettingsSchema.parse(patchTaskView(value,patch));
  views[key]=value;writes.set(key,value);
 }
 return {views,writes};
}
