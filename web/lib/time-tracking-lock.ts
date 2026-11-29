import type {Query} from './postgres-adapter';
export const lockTimeTracking=(q:Query)=>q('SELECT pg_advisory_xact_lock(73526507)',[]);
export async function lockTimeMutation(q:Query){
 // Shared definitions -> SLA timers -> journal -> graph -> task rows.
 // The queue worker takes the same order before claiming events or executing actions.
 await q('SELECT pg_advisory_xact_lock_shared(73526505)',[]);
 await q('SELECT pg_advisory_xact_lock(73526506)',[]);await lockTimeTracking(q);
 await q('SELECT pg_advisory_xact_lock(73526503)',[]);await q('SELECT pg_advisory_xact_lock(73526502)',[]);
}
