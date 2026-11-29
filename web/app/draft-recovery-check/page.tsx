import {notFound} from 'next/navigation';
import {DraftRecoveryFixture} from './fixture';
export default function Page(){
 if(process.env.NODE_ENV!=='development')notFound();
 return <DraftRecoveryFixture/>;
}
