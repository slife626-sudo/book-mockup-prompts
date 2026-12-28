const $ = id => document.getElementById(id);
const TYPES = ['হার্ডকভার', 'পেপারব্যাক', 'বইয়ের স্তূপ', 'হাতে ধরা বই', 'থ্রিডি', 'ফেসবুক পোস্ট'];
const MAX_UPLOAD = 4.4e6;

let shown = []; // the cards on screen, in order
let items = [], ready = false, cat = '';
let current = null, editing = null;
let picked = null; // {blob: promise, w, h, show, url}; url is set once uploaded, so a retry does not upload again
let pick = 0; // numbers each image choice, so a slow one cannot land in the wrong form
let toastTimer, asked = null;
let key = ''; // the edit and delete password, kept on this device once the server has accepted it
try { key = localStorage.getItem('password') || ''; } catch { /* blocked: ask each visit */ }
const work = new Map();    // id → {state, error, row, fresh, gone, running, dirty}: changes not on the server yet
const touched = new Set(); // ids changed on this page; the local copy is newer than a list still loading
const cards = new WeakMap();

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const icon = name => {
  const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), u = document.createElementNS(NS, 'use');
  s.setAttribute('class', 'i'); s.setAttribute('aria-hidden', 'true');
  u.setAttribute('href', '#i-' + name);
  s.append(u);
  return s;
};
const toast = text => {
  const t = $('toast');
  t.textContent = text;
  if (t.matches(':popover-open')) t.hidePopover();
  t.showPopover(); // the top layer keeps it above an open dialog
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.hidePopover(), 2600);
};

async function api(path, options) {
  let r;
  try { r = await fetch('/api/' + path, options); }
  catch { throw new Error('ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।'); }
  const data = await r.json().catch(() => null);
  if (!r.ok) throw Object.assign(new Error(data?.error || 'সমস্যা হয়েছে, আবার চেষ্টা করুন।'), { status: r.status });
  return data;
}
const pass = () => ({ 'X-Password': encodeURIComponent(key) });
const send = (method, path, body) =>
  {
  const json = JSON.stringify(body);
  // keepalive lets it finish after the page closes; browsers cap that at 64 KB
  return api(path, { method, headers: { 'Content-Type': 'application/json', ...pass() }, body: json, keepalive: json.length < 15000 });
};

const nameOf = p => p.name || p.prompt.trim().split(/\s+/).slice(0, 6).join(' ') || 'নামহীন মোকাপ';
const cats = () => [...new Set(items.map(p => p.cat).filter(Boolean))];

function draw() {
  if (!ready && !items.length) return; // keep the loading or error state
  const q = $('q').value.trim().toLowerCase(), all = cats();
  if (cat && !all.includes(cat)) cat = '';
  $('cats').replaceChildren(...(all.length ? ['', ...all] : []).map(c => {
    const b = el('button', '', c || 'সব');
    b.append(el('span', '', (c ? items.filter(p => p.cat === c) : items).length.toLocaleString('bn')));
    b.setAttribute('aria-pressed', c === cat);
    b.onclick = () => { cat = c; draw(); };
    return b;
  }));
  const list = items.filter(p => (!cat || p.cat === cat) &&
    (!q || [p.name, p.prompt, p.cat].join(' ').toLowerCase().includes(q)));
  shown = list;
  $('grid').replaceChildren(...list.map((p, i) => {
    const j = work.get(p.id), sig = j ? j.state + j.error : '';
    let c = cards.get(p);
    if (c?.sig !== sig) cards.set(p, c = { sig, node: card(p, j, i < 4) }); // unchanged cards are reused
    return c.node;
  }));
  if (!ready) return;
  $('empty').hidden = !!list.length;
  $('add2').hidden = !!items.length;
  $('eh').textContent = items.length ? 'কিছু পাওয়া যায়নি' : 'এখনো কোনো প্রম্পট নেই';
  $('ep').textContent = items.length ? 'অন্য শব্দ দিয়ে খুঁজুন বা "সব" বাছুন।'
    : matchMedia('(hover:none)').matches ? 'নিচের বোতামে চেপে ছবি ও প্রম্পট যোগ করুন।'
    : 'মোকাপের ছবি কপি করে এই পেজে Ctrl+V চাপুন, ফর্ম নিজেই খুলে যাবে।';
}

function card(p, job, soon) {
  const a = el('article'), pic = el('button', 'pic'), body = el('div', 'body'), row = el('div', 'row');
  pic.setAttribute('aria-label', 'বড় করে দেখুন: ' + nameOf(p));
  if (p.show || p.img) {
    const i = el('img');
    i.loading = soon ? 'eager' : 'lazy'; i.decoding = 'async'; i.alt = nameOf(p);
    if (p.w) { i.width = p.w; i.height = p.h; }
    i.onerror = () => pic.replaceChildren(el('span', '', 'ছবি পাওয়া যায়নি'));
    i.src = p.show || p.img;
    pic.append(i);
  } else pic.append(el('span', '', 'ছবি নেই'));
  pic.onclick = () => view(p);
  const c = el('button', 'copy');
  c.append(icon('copy'), 'প্রম্পট কপি');
  c.onclick = () => copy(p);
  const e = el('button', 'icon');
  e.append(icon('edit'));
  e.title = 'এডিট'; e.setAttribute('aria-label', 'এডিট: ' + nameOf(p));
  e.onclick = () => askEdit(p, () => edit(p));
  row.append(c, e);
  body.append(el('h2', '', nameOf(p)));
  if (p.cat) body.append(el('span', 'tag', p.cat));
  body.append(el('p', '', p.prompt || 'প্রম্পট লেখা হয়নি'), row);
  a.append(pic, body);
  if (job) {
    const s = el('div', 'job ' + job.state, job.state === 'failed' ? 'সেভ হয়নি। ' + job.error : 'সেভ হচ্ছে…');
    if (job.state === 'failed') {
      const again = el('button', '', 'আবার চেষ্টা করুন');
      again.onclick = () => askEdit(p, () => sync(p.id));
      s.append(again);
    }
    pic.after(s);
  }
  return a;
}

async function copyText(text, done) {
  try { await navigator.clipboard.writeText(text); }
  catch { // the clipboard is blocked: the old way, from inside an open dialog so it can take focus
    const t = el('textarea'), back = document.activeElement;
    t.value = text;
    ($('view').open ? $('view') : document.body).append(t);
    t.select();
    const ok = document.execCommand('copy');
    t.remove(); back?.focus();
    if (!ok) { toast('কপি করা যায়নি। ব্রাউজারে কপির অনুমতি দিন।'); return; }
  }
  toast(done);
}
const copy = p => copyText(p.prompt, '✓ প্রম্পট কপি হয়েছে');

// Shows the prompt with its [208]-style parts as fields to fill in.
function showPrompt(text) {
  const parts = (text || 'প্রম্পট লেখা হয়নি').split(/\[([^\[\]\n]{1,60})\]/);
  $('hint').hidden = parts.length < 2;
  $('vtext').replaceChildren(...parts.map((t, i) => {
    if (i % 2 === 0) return t;
    const f = el('input');
    const fit = () => { f.style.width = Math.max(2, f.value.length) + 2 + 'ch'; };
    f.value = f.defaultValue = t; f.oninput = fit; fit();
    f.setAttribute('aria-label', 'আপনার মান, এখন ' + t);
    f.onfocus = () => f.select();
    return f;
  }));
}
// The brackets go back in; a field left empty keeps its first value.
const filledPrompt = () => [...$('vtext').childNodes]
  .map(n => (n.nodeName === 'INPUT' ? '[' + (n.value.trim() || n.defaultValue) + ']' : n.textContent)).join('');

const linkTo = id => location.origin + location.pathname + '#' + encodeURIComponent(id);
function step(by) {
  const i = shown.findIndex(p => p.id === current.id), p = shown[i + by];
  if (i >= 0 && p) view(p);
}
// Opens the prompt named in the address, for links people send each other.
function openLinked(final) {
  let id = '';
  try { id = decodeURIComponent(location.hash.slice(1)); } catch { /* not one of ours */ }
  if (!id || $('view').open || $('form').open) return;
  const p = items.find(p => p.id === id);
  if (p) view(p);
  else if (final) { history.replaceState(null, '', location.pathname); toast('এই প্রম্পটটি আর নেই।'); }
}

function view(p) {
  current = p;
  $('view').classList.toggle('noimg', !(p.show || p.img));
  $('vimg').parentElement.hidden = !(p.show || p.img);
  if (p.show || p.img) $('vimg').src = p.show || p.img;
  $('vn').textContent = nameOf(p);
  $('vc').textContent = p.cat;
  showPrompt(p.prompt);
  const at = shown.findIndex(i => i.id === p.id);
  $('vprev').hidden = $('vnext').hidden = shown.length < 2 || at < 0;
  $('vprev').disabled = at <= 0;
  $('vnext').disabled = at === shown.length - 1;
  history.replaceState(null, '', '#' + encodeURIComponent(p.id));
  if (!$('view').open) $('view').showModal();
}

function edit(p) {
  $('view').close();
  editing = p || null; picked = null; pick++;
  $('save').disabled = false;
  $('err').textContent = '';
  $('ft').textContent = p ? 'প্রম্পট এডিট' : 'নতুন প্রম্পট';
  $('prompt').value = p?.prompt || '';
  $('name').value = p?.name || '';
  $('cat').value = p?.cat || cat;
  $('cl').replaceChildren(...[...new Set([...cats(), ...TYPES])].map(c => {
    const o = el('option'); o.value = c; return o;
  }));
  preview(p?.show || p?.img || '');
  if (!$('form').open) $('form').showModal();
  $('prompt').focus();
}

function preview(u) {
  $('prev').hidden = !u;
  if (u) $('prev').src = u;
  $('dt').textContent = u ? 'ছবি বদলাতে নতুন ছবি দিন' : 'প্রিভিউ ছবি দিন';
}

const toBlob = (canvas, type) => new Promise(r => canvas.toBlob(r, type, .88));

const MAX_SIDE = 1600;
async function shrink(file, m) {
  const k = Math.min(1, MAX_SIDE / Math.max(m.width, m.height));
  const keep = file.type === 'image/gif' ? MAX_UPLOAD // drawing would drop the animation
    : k === 1 && /^image\/(png|jpeg|webp)$/.test(file.type) ? 4e5 : 0;
  if (file.size <= keep) return file;
  const c = el('canvas');
  c.width = Math.max(1, Math.round(m.width * k)); c.height = Math.max(1, Math.round(m.height * k));
  c.getContext('2d').drawImage(m, 0, 0, c.width, c.height);
  let b = await toBlob(c, 'image/webp');
  if (b?.type !== 'image/webp') b = await toBlob(c, 'image/jpeg'); // Safari cannot write WebP
  if (!b || b.size > MAX_UPLOAD) throw new Error('ছবিটি অনেক বড়, ছোট করে দিন।');
  return b;
}

async function take(file) {
  if (!file) return;
  if (!$('form').open) edit();
  const n = ++pick;
  $('err').textContent = '';
  $('save').disabled = true; // saving before the image is read would drop it
  try {
    const m = await createImageBitmap(file);
    if (n !== pick) return;
    picked = { blob: shrink(file, m), w: m.width, h: m.height, show: URL.createObjectURL(file) };
    picked.blob.catch(() => {}); // reported when the save needs it
    preview(picked.show);
  } catch { if (n === pick) $('err').textContent = 'এই ছবিটি নেওয়া যায়নি। JPG, PNG বা WebP দিন।'; }
  if (n === pick) $('save').disabled = false;
}

const put = row => { items = items.map(p => (p.id === row.id ? row : p)); };
function remember() {
  const rows = items.filter(p => !work.has(p.id)).map(({ show, file, ...p }) => p);
  try { localStorage.setItem('prompts', JSON.stringify(rows)); } catch { /* full or blocked: only the instant start is lost */ }
}

// Shows the change at once and sends it in the background.
function save(e) {
  e.preventDefault();
  const old = editing, prompt = $('prompt').value.trim(), file = picked || old?.file;
  if (!prompt && !file && !old?.img) { $('err').textContent = 'প্রম্পট অথবা ছবি, অন্তত একটি দিন।'; return; }
  const row = {
    id: old?.id || crypto.randomUUID(), prompt, name: $('name').value.trim(), cat: $('cat').value.trim(),
    img: old?.img || '', w: file?.w || old?.w || 0, h: file?.h || old?.h || 0, show: file?.show, file,
  };
  if (old) put(row); else items = [row, ...items];
  const j = work.get(row.id) || { fresh: !old };
  j.row = row;
  work.set(row.id, j);
  $('form').close();
  sync(row.id);
}

// Opens the small dialog: a password, a confirmation, or both. `then` runs once the password is known to be right.
function ask({ p, title, note = '', go, danger = false, error = '', then }) {
  asked = then;
  $('view').close();
  $('at').textContent = title;
  $('an').textContent = nameOf(p);
  $('note').textContent = note;
  $('aerr').textContent = error;
  $('ago').textContent = go;
  $('ago').className = danger ? 'danger' : 'main';
  $('apw').hidden = !!key || neverSaved(p.id);
  $('pw').value = '';
  if (!$('ask').open) $('ask').showModal();
  ($('apw').hidden ? $('acancel') : $('pw')).focus();
}
const askDelete = (p, error) => ask({ p, error, title: 'প্রম্পটটি মুছবেন?', note: ' স্থায়ীভাবে মুছে যাবে, আর ফেরানো যাবে না।', go: 'মুছে ফেলুন', danger: true, then: () => remove(p) });
const askEdit = (p, then) => (key || neverSaved(p.id) ? then()
  : ask({ p, title: 'এডিট করতে পাসওয়ার্ড দিন', go: 'এগিয়ে যান', then }));
function setKey(k) {
  key = k;
  try { k ? localStorage.setItem('password', k) : localStorage.removeItem('password'); } catch { /* asked again next visit */ }
}
const neverSaved = id => { const j = work.get(id); return !!j?.fresh && !j.running; };

function remove(p) {
  if (neverSaved(p.id)) { // exists only on this page
    work.delete(p.id);
    items = items.filter(i => i.id !== p.id);
    draw();
    return;
  }
  const j = work.get(p.id) || {};
  j.gone = { p, at: items.findIndex(i => i.id === p.id) };
  work.set(p.id, j);
  items = items.filter(i => i.id !== p.id);
  sync(p.id);
}

// One request at a time per prompt; a change made meanwhile is sent right after.
async function sync(id) {
  const j = work.get(id);
  if (!j) return;
  touched.add(id);
  j.dirty = true;
  if (j.running) return;
  j.running = true; j.state = 'saving'; j.error = '';
  draw();
  try {
    while (j.dirty) {
      j.dirty = false;
      const at = 'prompts?id=' + encodeURIComponent(id);
      if (j.gone) {
        await api(at, { method: 'DELETE', keepalive: true, headers: pass() });
        continue;
      }
      const { show, file, ...data } = j.row;
      if (file) {
        if (!file.url) {
          const b = await file.blob;
          file.url = (await api('upload', { method: 'POST', headers: { 'Content-Type': b.type }, body: b })).url;
        }
        data.img = file.url;
      }
      const saved = await (j.fresh ? send('POST', 'prompts', data) : send('PUT', at, data));
      // an earlier try did reach the server, and the text was changed since: send that as an edit
      if (j.fresh && ['name', 'cat', 'prompt', 'img'].some(k => saved[k] !== data[k])) j.dirty = true;
      j.fresh = false;
      if (!j.dirty) put({ ...saved, show, file });
    }
    work.delete(id);
    toast(j.gone ? 'মুছে ফেলা হয়েছে' : '✓ সেভ হয়েছে');
  } catch (x) {
    const denied = x.status === 401 || x.status === 503;
    if (denied) setKey('');
    j.state = 'failed'; j.error = x.message;
    if (j.gone) {
      const { p, at } = j.gone;
      items = items.toSpliced(at, 0, p);
      j.gone = null;
      if (!j.row) work.delete(id);
      if (denied && !$('form').open) askDelete(p, x.message); // never over a form being filled in
      else toast('মোছা যায়নি। ' + x.message);
    }
  }
  j.running = false;
  remember();
  draw();
}

$('add').onclick = $('add2').onclick = () => edit();
$('q').oninput = draw;
$('f').onsubmit = save;
$('cancel').onclick = () => $('form').close();
$('form').onclose = () => { pick++; };
$('file').onchange = e => { take(e.target.files[0]); e.target.value = ''; };
$('view').onclick = e => { if (e.target === $('view')) $('view').close(); }; // the backdrop
$('vimg').onerror = () => { $('vimg').parentElement.hidden = true; $('view').classList.add('noimg'); };
// Phones have no Ctrl+V, so a button reads the clipboard.
$('paste').hidden = !navigator.clipboard?.read;
$('paste').onclick = async () => {
  const n = pick;
  let file, denied = false;
  $('err').textContent = '';
  try {
    for (const item of await navigator.clipboard.read()) {
      const type = item.types.find(t => t.startsWith('image/'));
      if (type) { file = await item.getType(type); break; }
    }
  } catch (x) { denied = x.name === 'NotAllowedError'; }
  if (n !== pick || !$('form').open) return; // closed or another image chosen meanwhile
  if (file) take(file);
  else $('err').textContent = denied ? 'ব্রাউজার কপি করা ছবি পড়ার অনুমতি দেয়নি। অনুমতি দিন, অথবা ওপরের ঘরে চেপে গ্যালারি থেকে ছবিটি বাছুন।'
    : 'কপি করা কোনো ছবি পাওয়া যায়নি। ছবিটি আবার কপি করুন, অথবা ওপরের ঘরে চেপে গ্যালারি থেকে বাছুন।';
  if (!file) $('err').scrollIntoView({ block: 'center' });
};
$('vclose').onclick = () => $('view').close();
$('vcopy').onclick = () => copyText(filledPrompt(), '✓ প্রম্পট কপি হয়েছে');
$('vlink').onclick = () => copyText(linkTo(current.id), '✓ লিংক কপি হয়েছে');
$('vprev').onclick = () => step(-1);
$('vnext').onclick = () => step(1);
$('view').onkeydown = e => {
  if (e.target.tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'ArrowLeft') step(-1);
  if (e.key === 'ArrowRight') step(1);
};
$('view').onclose = () => { if (!$('view').open) history.replaceState(null, '', location.pathname); };
addEventListener('hashchange', () => openLinked(true));
$('vedit').onclick = () => askEdit(current, () => edit(current));
$('vdel').onclick = () => askDelete(current);
$('acancel').onclick = () => $('ask').close();
$('ask').onclose = () => { asked = null; };
$('af').onsubmit = async e => {
  e.preventDefault();
  const then = asked;
  if (!$('apw').hidden) {
    const typed = $('pw').value;
    if (!typed) { $('aerr').textContent = 'পাসওয়ার্ড দিন।'; $('pw').focus(); return; }
    $('aerr').textContent = ''; $('ago').disabled = true;
    try {
      await api('password', { method: 'POST', headers: { 'X-Password': encodeURIComponent(typed) } });
      setKey(typed);
    } catch (x) {
      if (asked === then) { $('aerr').textContent = x.message; $('pw').select(); }
      return;
    } finally { $('ago').disabled = false; }
    if (asked !== then) return; // cancelled while checking
  }
  $('ask').close();
  then();
};
addEventListener('beforeunload', e => { if (work.size) e.preventDefault(); });
addEventListener('online', () => { for (const [id, j] of work) if (j.state === 'failed' && (key || j.fresh)) sync(id); });

addEventListener('paste', e => {
  if ($('ask').open) return;
  const f = [...e.clipboardData?.files || []].find(f => f.type.startsWith('image/'));
  if (f) { e.preventDefault(); take(f); return; }
  const t = e.clipboardData?.getData('text/plain');
  if (t && !$('form').open && !$('view').open && !/INPUT|TEXTAREA/.test(e.target.tagName)) {
    e.preventDefault(); edit(); $('prompt').value = t;
  }
});
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => {
  const f = e.dataTransfer?.files?.[0];
  if (f) { e.preventDefault(); if (!$('ask').open) take(f); }
});

// The last list shows at once; the server's list replaces it when it arrives.
try { items = JSON.parse(localStorage.getItem('prompts')) || []; } catch { items = []; }
if (items.length) { ready = true; draw(); openLinked(false); }
else $('grid').replaceChildren(...Array.from({ length: 4 }, () => {
  const a = el('article', 'ghost'), b = el('div', 'body');
  a.setAttribute('aria-hidden', 'true');
  b.append(el('i'), el('i'));
  a.append(el('div', 'pic'), b);
  return a;
}));
api('prompts').then(rows => {
  const mine = new Map(items.filter(p => touched.has(p.id)).map(p => [p.id, p]));
  const old = new Map(items.map(p => [p.id, p])), had = new Set(rows.map(p => p.id));
  const same = (a, b) => a && Object.keys(b).every(k => a[k] === b[k]);
  items = [...[...mine.values()].filter(p => !had.has(p.id)),
    ...rows.filter(p => !touched.has(p.id) || mine.has(p.id))
      .map(p => mine.get(p.id) || (same(old.get(p.id), p) ? old.get(p.id) : p))];
  ready = true; remember(); draw(); openLinked(true);
}, x => {
  if (items.length) { toast('নতুন তালিকা আনা যায়নি। ' + x.message); return; }
  $('grid').replaceChildren(); $('empty').hidden = false;
  $('eh').textContent = 'প্রম্পট লোড হয়নি'; $('ep').textContent = x.message;
});
