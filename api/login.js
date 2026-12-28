import { checkPassword, clearCookie, configured, isAdmin, sessionCookie } from '../lib/auth.js';
import { fail, json, open } from '../lib/http.js';

export const GET = open(req => json({ admin: isAdmin(req) }));

export const POST = open(async req => {
  if (!configured()) return fail('Vercel-এ ADMIN_PASSWORD সেট করা হয়নি।', 503);
  const body = await req.json().catch(() => null);
  if (!checkPassword(body?.password)) {
    await new Promise(r => setTimeout(r, 1000)); // slows down guessing
    return fail('পাসওয়ার্ড মেলেনি।', 401);
  }
  return json({ admin: true }, 200, { 'Set-Cookie': sessionCookie() });
});

export const DELETE = open(() => json({ admin: false }, 200, { 'Set-Cookie': clearCookie }));
