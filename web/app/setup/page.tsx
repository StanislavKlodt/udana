import {database} from '@/lib/database';
import {AuthForm} from '../work/auth-form';
export const dynamic='force-dynamic';
export default async function Setup(){const initialized=await database().prepare('SELECT value FROM auth_settings WHERE key=?').bind('owner_initialized').first();if(initialized||!process.env.WORK_SETUP_TOKEN)return <main className="boot"><h1>Настройка недоступна</h1><p>Для входа используй учётную запись, которую выдал администратор.</p><a href="/login">Перейти ко входу</a></main>;return <AuthForm mode="setup"/>;}
