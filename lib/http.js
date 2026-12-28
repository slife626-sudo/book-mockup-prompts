import { isAdmin } from './auth.js';

export const json = (data, status = 200, headers = {}) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

export const fail = (message, status = 400) => json({ error: message }, status);

const run = fn => async req => {
  try {
    return await fn(req);
  } catch (e) {
    console.error(e);
    return fail('সার্ভারে সমস্যা হয়েছে। একটু পরে আবার চেষ্টা করুন।', 500);
  }
};
export const open = run;
export const adminOnly = fn =>
  run(req => (isAdmin(req) ? fn(req) : fail('আগে লগইন করুন।', 401)));
