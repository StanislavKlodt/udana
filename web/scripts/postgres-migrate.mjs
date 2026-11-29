import {readFileSync} from 'node:fs';
import {Pool} from 'pg';

export function connectionPool() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('Set DATABASE_URL in .env.local (never commit it).');
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(new URL(connectionString).hostname);
  return new Pool({connectionString, max:1, ssl:local ? false : {
    rejectUnauthorized:true,
    ...(process.env.DATABASE_CA_CERT ? {ca:process.env.DATABASE_CA_CERT} : {}),
  }});
}

export async function migrate(pool) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(readFileSync(new URL('../supabase/001-work-schema.sql',import.meta.url),'utf8'));
    await client.query(readFileSync(new URL('../supabase/task-card-schema.sql',import.meta.url),'utf8'));
    await client.query(readFileSync(new URL('../postgres/knowledge.sql',import.meta.url),'utf8'));
    await client.query(readFileSync(new URL('../postgres/project-forms.sql',import.meta.url),'utf8'));
    await client.query(readFileSync(new URL('../postgres/project-automations.sql',import.meta.url),'utf8'));
    await client.query(readFileSync(new URL('../postgres/automation-webhooks.sql',import.meta.url),'utf8'));
    await client.query(readFileSync(new URL('../postgres/task-timers.sql',import.meta.url),'utf8'));
    await client.query(readFileSync(new URL('../postgres/time-tracking.sql',import.meta.url),'utf8'));
    await client.query(readFileSync(new URL('../postgres/csv-import-jobs.sql',import.meta.url),'utf8'));
    await client.query(readFileSync(new URL('../postgres/custom-task-ids.sql',import.meta.url),'utf8'));
    await client.query('COMMIT');
  } catch(error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

if (process.argv[1]?.endsWith('postgres-migrate.mjs')) {
  const pool = connectionPool();
  try { await migrate(pool); console.log('Work private schema ready.'); }
  catch(error) { console.error('Migration failed:',error.code || error.name); process.exitCode=1; }
  finally { await pool.end(); }
}
