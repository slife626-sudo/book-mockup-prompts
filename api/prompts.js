import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { del } from '@vercel/blob';
import { query } from '../lib/db.js';
import { fail, json, open } from '../lib/http.js';

const COLS = 'id, name, cat, prompt, img, w, h';
const BLOB = /^https:\/\/[a-z0-9-]+\.public\.blob\.vercel-storage\.com\//;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const idOf = req => new URL(req.url, 'http://localhost').searchParams.get('id') || '';

// Everything else is open; deleting needs the owner's password.
async function refuseDelete(req) {
  const want = process.env.ADMIN_PASSWORD;
  if (!want) return fail('মোছার পাসওয়ার্ড এখনো বসানো হয়নি। Vercel-এ ADMIN_PASSWORD যোগ করে Redeploy করুন।', 503);
  const hash = s => createHash('sha256').update(s).digest();
  // sent URI-encoded, because a header cannot carry Bangla letters
  if (timingSafeEqual(hash(req.headers.get('x-delete-password') || ''), hash(encodeURIComponent(want)))) return null;
  await new Promise(r => setTimeout(r, 1000)); // slows down guessing
  return fail('পাসওয়ার্ড মেলেনি।', 401);
}

async function dropImage(url) {
  if (!BLOB.test(url || '')) return; // images shipped in the repository stay
  await del(url).catch(e => console.error('blob not deleted', url, e));
}

async function fields(req) {
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== 'object') return null;
  const text = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
  const size = v => (Number.isInteger(v) && v > 0 && v < 1e5 ? v : 0);
  const img = text(b.img, 1000);
  if (img && !BLOB.test(img) && !/^\/seed\/[\w-]+\.webp$/.test(img)) return null;
  const prompt = text(b.prompt, 20000);
  if (!prompt && !img) return null;
  const id = UUID.test(b.id) ? b.id : randomUUID();
  return { id, f: [text(b.name, 300), text(b.cat, 100), prompt, img, size(b.w), size(b.h)] };
}

export const GET = open(async () => {
  const { rows } = await query(`select ${COLS} from prompts order by created_at desc, id`);
  return json(rows);
});

export const POST = open(async req => {
  const b = await fields(req);
  if (!b) return fail('প্রম্পট অথবা ছবি, অন্তত একটি দিন।');
  // The page picks the id, so a retry after a lost answer does not add a second copy.
  const { rows } = await query(
    `insert into prompts (id, name, cat, prompt, img, w, h)
     values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (id) do update set name = $2, cat = $3, prompt = $4, img = $5, w = $6, h = $7
     returning ${COLS}`, [b.id, ...b.f]);
  return json(rows[0], 201);
});

export const PUT = open(async req => {
  const b = await fields(req);
  if (!b) return fail('প্রম্পট অথবা ছবি, অন্তত একটি দিন।');
  const { rows } = await query(
    `with old as (select img from prompts where id = $1)
     update prompts set name = $2, cat = $3, prompt = $4, img = $5, w = $6, h = $7
     where id = $1 returning ${COLS}, (select img from old) as old_img`, [idOf(req), ...b.f]);
  if (!rows.length) return fail('প্রম্পটটি আর নেই।', 404);
  const { old_img, ...row } = rows[0];
  if (old_img !== row.img) await dropImage(old_img);
  return json(row);
});

export const DELETE = open(async req => {
  const refused = await refuseDelete(req);
  if (refused) return refused;
  const { rows } = await query('delete from prompts where id = $1 returning img', [idOf(req)]);
  if (rows.length) await dropImage(rows[0].img);
  return json({ ok: true });
});
