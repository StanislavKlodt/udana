import {redirect} from 'next/navigation';
import {currentAccount} from '@/lib/auth';
import {AuthForm} from '../work/auth-form';
export const dynamic='force-dynamic';
export default async function Change(){if(!await currentAccount())redirect('/login');return <AuthForm mode="change"/>;}
