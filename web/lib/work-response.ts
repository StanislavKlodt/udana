import {createHash} from 'node:crypto';
import {workValidator} from './work-validator';

// Polling keeps collaboration responsive, but unchanged data need not be resent.
// Authentication always runs before reaching this helper; no shared cache is used.
export function workResponse(data: unknown, request: Request) {
  const body=JSON.stringify(data);
  const etag='"'+createHash('sha256').update(body).digest('hex')+'"';
  const headers={'Cache-Control':'private, no-store',Vary:'Cookie',ETag:etag};
  const matches=(request.headers.get('if-none-match')||'').split(',').some(value=>{
    return workValidator(value)===etag;
  });
  if(matches)return new Response(null,{status:304,headers});
  return new Response(body,{headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
}
