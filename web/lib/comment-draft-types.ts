import {z} from 'zod';

export const commentDraftTaskId=z.string().min(1).max(200);
export const commentDraftHtmlLimit=1000000;
const version=z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const commentDraftEditSchema=z.object({id:commentDraftTaskId,version:version.refine(v=>v>0)}).strict().nullable();
export const commentDraftPendingValueSchema=z.object({
 action:z.enum(['comment.create','comment.update']),id:commentDraftTaskId,html:z.string(),
 version:version.refine(v=>v>0).optional(),mutationId:z.string().uuid().optional(),
}).strict().superRefine((v,ctx)=>{
 if(v.action==='comment.update'&&(!v.version||!v.mutationId))ctx.addIssue({code:'custom',message:'Не хватает версии правки.'});
 if(v.action==='comment.create'&&(v.version!==undefined||v.mutationId!==undefined))ctx.addIssue({code:'custom',message:'Неверные параметры нового комментария.'});
 if(v.action==='comment.create'&&!z.string().uuid().safeParse(v.id).success)ctx.addIssue({code:'custom',message:'Неверный идентификатор нового комментария.'});
}).nullable();
export const commentDraftPendingSchema=commentDraftPendingValueSchema.superRefine((v,ctx)=>{if(v&&v.html.length>commentDraftHtmlLimit)ctx.addIssue({code:'custom',message:'Комментарий слишком длинный.'});});
export const commentDraftSaveSchema=z.object({
 userId:commentDraftTaskId,taskId:commentDraftTaskId,version:version.max(Number.MAX_SAFE_INTEGER-1),mutationId:z.string().uuid(),
 html:z.string().max(commentDraftHtmlLimit),editing:commentDraftEditSchema.default(null),pending:commentDraftPendingSchema.default(null),
}).strict();
export const commentDraftSchema=commentDraftSaveSchema.omit({userId:true}).extend({
 version:version.refine(v=>v>0),baseVersion:version,updated:z.string().datetime(),
 html:z.string(),pending:commentDraftPendingValueSchema,
});
export type CommentDraft=z.infer<typeof commentDraftSchema>;
export type CommentDraftSave=z.infer<typeof commentDraftSaveSchema>;
export type CommentDraftEdit=z.infer<typeof commentDraftEditSchema>;
export type CommentDraftPending=z.infer<typeof commentDraftPendingSchema>;
export type CommentDraftListItem=CommentDraft&{title:string;taskDeleted:boolean};

export function commentDraftPrefix(userId:string){return 'comment-draft:v1:'+encodeURIComponent(userId)+':';}
export function commentDraftKey(userId:string,taskId:string){return commentDraftPrefix(userId)+encodeURIComponent(taskId);}
