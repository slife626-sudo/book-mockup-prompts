import { refuse } from '../lib/auth.js';
import { json, open } from '../lib/http.js';

// Lets the page check the password before someone starts editing.
export const POST = open(async req => (await refuse(req)) || json({ ok: true }));
