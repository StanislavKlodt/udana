import {z} from 'zod';
import {projectViewsSchema,recommendedProjectViews} from './project-views';
export const projectCreateSchema=z.object({id:z.string().uuid().optional(),name:z.string().trim().min(1).max(300),description:z.string().max(10000).default(''),color:z.string().regex(/^#[0-9a-fA-F]{6}$/),enabledViews:projectViewsSchema.default(recommendedProjectViews),structure:z.enum(['blank','kanban']).default('kanban')}).strict();
export const csvNewProjectSchema=projectCreateSchema.omit({id:true,structure:true});
export type CsvNewProject=import('zod').infer<typeof csvNewProjectSchema>;
