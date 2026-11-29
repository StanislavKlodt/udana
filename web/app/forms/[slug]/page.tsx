'use client';
import {use,useEffect,useState} from 'react';
import {ProjectFormResponder} from '@/app/work/project-form-responder';
import type {FormDefinition} from '@/lib/project-form-types';
export default function FormPage({params}:{params:Promise<{slug:string}>}){const {slug}=use(params);const [data,setData]=useState<{definition:FormDefinition;version:number}|null>(null),[error,setError]=useState(''),[login,setLogin]=useState(false);
 useEffect(()=>{const abort=new AbortController();fetch('/api/forms/'+encodeURIComponent(slug),{cache:'no-store',signal:abort.signal}).then(async r=>{const b=await r.json() as {error?:string;definition:FormDefinition;version:number};if(!r.ok){setLogin(r.status===401);throw Error(b.error||'Не удалось открыть форму.');}setData(b);}).catch(e=>{if(e.name!=='AbortError')setError(e.message);});return()=>abort.abort();},[slug]);
 return <main className="project-form-public">{data?<ProjectFormResponder key={slug} definition={data.definition} version={data.version} slug={slug}/>:<div className="project-form-response"><h1>Форма Udana</h1><p role={error?'alert':undefined}>{error||'Загрузка формы…'}</p>{login&&<><a className="primary" href="/login">Войти в Udana</a><p>После входа вернитесь к ссылке на форму.</p></>}</div>}</main>;
}
