import { put } from '@vercel/blob';
import { adminOnly, fail, json } from '../lib/http.js';

const TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
const MAX = 4.4e6; // Vercel refuses request bodies above 4.5 MB

export const POST = adminOnly(async req => {
  const type = req.headers.get('content-type') || '';
  if (!Object.hasOwn(TYPES, type)) return fail('JPG, PNG, WebP বা GIF ছবি দিন।', 415);
  const body = Buffer.from(await req.arrayBuffer());
  if (!body.length) return fail('ছবিটি খালি।');
  if (body.length > MAX) return fail('ছবিটি অনেক বড়।', 413);
  const blob = await put('mockups/mockup.' + TYPES[type], body, {
    access: 'public', addRandomSuffix: true, contentType: type,
  });
  return json({ url: blob.url }, 201);
});
