import {z} from 'zod';
export const customFieldReference=z.string().regex(/^custom:[A-Za-z0-9._-]{1,180}$/);
export const filterRuleSchema=z.object({
 field:z.union([z.enum(['due','start','author','created','updated','completed','kind','tag','collaborator']),customFieldReference]),
 operator:z.enum(['is','not','empty','not-empty','between','not-between','before','after','contains','not-contains']),
 value:z.string().max(200),to:z.string().max(200).default(''),
});
