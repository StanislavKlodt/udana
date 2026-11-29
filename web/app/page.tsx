import {redirect} from 'next/navigation';
import {currentAccount} from '@/lib/auth';
import Workspace from './work/workspace';
export const dynamic='force-dynamic';
export default async function Home(){const a=await currentAccount();if(!a)redirect('/login');if(a.must_change)redirect('/change-password');return <Workspace/>;}
