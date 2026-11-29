import type {CustomField} from './work-types';

export function normalizeTaskIdField(field:CustomField):CustomField{
 if(field.type!=='custom_id'){
  if(field.idPrefix!==undefined)throw Error('Префикс ID доступен только полю ID.');
  return field;
 }
 const prefix=field.idPrefix?.trim().toUpperCase();
 if(!prefix||!/^[A-Z0-9]{1,20}$/.test(prefix))throw Error('Введите префикс ID: от 1 до 20 латинских букв или цифр.');
 if(!field.readOnly)throw Error('Значение поля ID назначается автоматически.');
 if(field.library!==true)throw Error('Поле ID должно быть доступно в общей библиотеке.');
 return {...field,idPrefix:prefix};
}
