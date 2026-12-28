import pg from 'pg';
import { attachDatabasePool } from '@vercel/functions';

let pool;
function getPool() {
  if (pool) return pool;
  const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!connectionString) throw new Error('DATABASE_URL is not set');
  pool = new pg.Pool({ connectionString, max: 5, idleTimeoutMillis: 5000 });
  pool.on('error', e => console.error('idle db client', e));
  attachDatabasePool(pool);
  return pool;
}

// Runs once, the first time the table is found missing. The lock keeps
// simultaneous first requests from creating it twice.
const SETUP = `
select pg_advisory_xact_lock(740211);
create table if not exists prompts (
  id text primary key,
  name text not null default '',
  cat text not null default '',
  prompt text not null default '',
  img text not null default '',
  w integer not null default 0,
  h integer not null default 0,
  created_at timestamptz not null default now()
);
insert into prompts (id, name, cat, prompt, img, w, h, created_at) values (
  'my79ff1b6owe8', 'কাঠের টেবিল', 'পেপারব্যাক',
  'Photorealistic shot of the attached paperback book (~[208] pages, [8]mm thick),,height [9.3] inches, width [7.0] inches), standing upright on a minimalist wooden shelf with softly blurred plants and warm wall lights behind. islamic bookstore vibe, 1:1, exact cover.',
  '/seed/kather-table.webp', 1800, 1800, to_timestamp(1798461308.639)
) on conflict do nothing;`;

export async function query(text, params) {
  const db = getPool();
  try {
    return await db.query(text, params);
  } catch (e) {
    if (e.code !== '42P01') throw e; // undefined_table
    await db.query(SETUP);
    return db.query(text, params);
  }
}
