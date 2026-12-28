import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const NAME = 'admin';
const DAYS = 30;
const secret = () => process.env.ADMIN_PASSWORD || '';
const same = (a, b) => {
  const h = s => createHash('sha256').update(s).digest();
  return timingSafeEqual(h(a), h(b));
};
const sign = exp => createHmac('sha256', secret()).update('session:' + exp).digest('hex');

export const configured = () => !!secret();
export const checkPassword = p => configured() && typeof p === 'string' && same(p, secret());

export function isAdmin(req) {
  if (!configured()) return false;
  const m = (req.headers.get('cookie') || '').match(/(?:^|;\s*)admin=(\d+)\.([0-9a-f]{64})(?:;|$)/);
  return !!m && Number(m[1]) > Date.now() && same(m[2], sign(m[1]));
}

const attrs = 'Path=/; HttpOnly; Secure; SameSite=Strict';
export function sessionCookie() {
  const exp = Date.now() + DAYS * 864e5;
  return `${NAME}=${exp}.${sign(exp)}; Max-Age=${DAYS * 86400}; ${attrs}`;
}
export const clearCookie = `${NAME}=; Max-Age=0; ${attrs}`;
