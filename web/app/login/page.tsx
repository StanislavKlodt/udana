import {redirect} from 'next/navigation';
import {currentAccount} from '@/lib/auth';
import {AuthForm} from '../work/auth-form';
export const dynamic='force-dynamic';
export default async function Login(){const a=await currentAccount();if(a)redirect(a.must_change?'/change-password':'/');return <AuthForm mode="login"/>;}
