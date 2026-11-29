import {savedTaskViewSettingsSchema,type ViewSettings,type SavedTaskView} from './view-settings';
export function snapshotTaskView(settings:ViewSettings){return savedTaskViewSettingsSchema.parse(settings);}
export function patchTaskView(current:ViewSettings,patch:Partial<ViewSettings>):ViewSettings{
 const next={...current,...patch};
 if(next.selectedCustomView&&!('customViews' in patch))next.customViews=next.customViews.map(view=>view.id===next.selectedCustomView?{...view,settings:snapshotTaskView(next)}:view);
 return next;
}
export function selectTaskView(current:ViewSettings,view:SavedTaskView){return {...current,...view.settings,selectedCustomView:view.id};}
