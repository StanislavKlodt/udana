type Source={sourceOutputName?:string;triggers:{type:string;outputName?:string}[]};
// Asana's OR events share one source object. Its name is presentation, never an identity.
export function automationSourceName(source:Source){
 return source.triggers.some(t=>t.type==='scheduled')?'Проект':source.sourceOutputName?.trim()||source.triggers.find(t=>t.type==='webhook')?.outputName?.trim()||'Задача';
}
