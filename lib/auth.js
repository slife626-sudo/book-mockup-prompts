import { createHash, timingSafeEqual } from 'node:crypto';
import { fail } from './http.js';

const hash = s => createHash('sha256').update(s).digest();

// Viewing and adding are open; editing and deleting need the owner's password.
// Returns the refusal to send, or null when the password is right.
export async function refuse(req) {
  const want = process.env.ADMIN_PASSWORD;
  if (!want) return fail('পাসওয়ার্ড এখনো বসানো হয়নি। Vercel-এ ADMIN_PASSWORD যোগ করে Redeploy করুন।', 503);
  // sent URI-encoded, because a header cannot carry Bangla letters
  if (timingSafeEqual(hash(req.headers.get('x-password') || ''), hash(encodeURIComponent(want)))) return null;
  await new Promise(r => setTimeout(r, 1000)); // slows down guessing
  return fail('পাসওয়ার্ড মেলেনি।', 401);
}
