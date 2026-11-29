import {z} from 'zod';
import type {CustomField,Member} from './work-types';
export const fieldId=z.string().min(1).max(200);
export const numberFormatSchema=z.object({style:z.enum(['number','percentage','currency','custom','none']),precision:z.number().int().min(0).max(6),currency:z.string().regex(/^[A-Z]{3}$/).optional(),label:z.string().max(30).optional(),position:z.enum(['prefix','suffix']).optional()}).strict();
export const fieldOptionSchema=z.object({id:fieldId,name:z.string().trim().min(1).max(300),color:z.string().max(100).optional(),enabled:z.boolean().optional()}).strict();
export const formulaSchema=z.object({expression:z.string().min(1).max(2000),bindings:z.record(fieldId).refine(v=>Object.keys(v).length<=100),timeZone:z.string().min(1).max(100),resultType:z.enum(['number','date'])}).strict();
export const fieldDefinitionSchema=z.object({id:fieldId,name:z.string().trim().min(1).max(300),type:z.string().min(1).max(100),readOnly:z.boolean(),options:z.array(fieldOptionSchema).max(1000),description:z.string().max(3000).optional(),library:z.boolean().optional(),notifyChanges:z.boolean().optional(),version:z.number().int().nonnegative().optional(),creator:fieldId.optional(),numberFormat:numberFormatSchema.optional(),formula:formulaSchema.optional(),timeKind:z.enum(['estimated','actual']).optional(),idPrefix:z.string().max(20).optional()}).strict();
export const nativeFieldsSchema=z.array(fieldDefinitionSchema).max(150).refine(fields=>new Set(fields.map(f=>f.id)).size===fields.length);
export const fieldTypes:[string,string][]=[['enum','Выбор по одному'],['multi_enum','Множественный выбор'],['date','Дата'],['people','Люди'],['text','Текст'],['number','Число'],['formula','Формула'],['custom_id','ID'],['timer','Таймер']];
export function canEditField(field:CustomField,me:Member){return me.role==='admin'||field.creator===me.id;}
// Missing options are retired, never erased: historical task values still have labels.
export function mergeFieldOptions(previous:CustomField['options'],next:CustomField['options']){
 const ids=new Set(next.map(o=>o.id));return [...next,...previous.filter(o=>!ids.has(o.id)).map(o=>({...o,enabled:false}))];
}
