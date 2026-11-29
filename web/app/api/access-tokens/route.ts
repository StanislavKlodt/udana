import {z} from 'zod';
import {member,sameOrigin,database} from '@/lib/work-server';
import {authFailure} from '@/lib/auth';
import {accessTokens,createAccessToken,revokeAccessToken} from '@/lib/access-tokens';
import {formRequestBody} from '@/lib/form-request-body';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
export async function GET(){try{const a=await member();return Response.json(await accessTokens(a.userId),{headers});}catch(e){return authFailure(e);}}
export async function POST(request:Request){try{
 sameOrigin(request);const a=await member(),v=z.object({action:z.enum(['create','revoke']),payload:z.record(z.unknown())}).strict().parse(await formRequestBody(request,2000));
 const result=await database().transaction(async q=>v.action==='create'?await createAccessToken(q,v.payload,a.userId):await revokeAccessToken(q,z.string().parse(v.payload.id),a.userId));
 return Response.json(result,{headers});
}catch(e){return authFailure(e);}}
