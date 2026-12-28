const $ = id => document.getElementById(id);
const TYPES = ['হার্ডকভার', 'পেপারব্যাক', 'বইয়ের স্তূপ', 'হাতে ধরা বই', 'থ্রিডি', 'ফেসবুক পোস্ট'];
const MAX_UPLOAD = 4.4e6;

let items = [], ready = false, cat = '';
let current = null, editing = null;
let picked = null; // {b, w, h, url}; url is set once uploaded, so a retry does not upload again
let busy = false, armed = false, toastTimer, previewUrl = '';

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
  if (!r.ok) throw new Error(data?.error || 'সমস্যা হয়েছে, আবার চেষ্টা করুন।');
  return data;
}
const send = (method, path, body) =>
  api(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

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
  $('grid').replaceChildren(...list.map(card));
  if (!ready) return;
  $('empty').hidden = !!list.length;
  $('add2').hidden = !!items.length;
  $('eh').textContent = items.length ? 'কিছু পাওয়া যায়নি' : 'এখনো কোনো প্রম্পট নেই';
  $('ep').textContent = items.length ? 'অন্য শব্দ দিয়ে খুঁজুন বা "সব" বাছুন।'
    : 'মোকাপের ছবি কপি করে এই পেজে Ctrl+V চাপুন, ফর্ম নিজেই খুলে যাবে।';
}

function card(p) {
  const a = el('article'), pic = el('button', 'pic'), body = el('div', 'body'), row = el('div', 'row');
  pic.setAttribute('aria-label', 'বড় করে দেখুন: ' + nameOf(p));
  if (p.img) {
    const i = el('img');
    i.loading = 'lazy'; i.alt = nameOf(p);
    if (p.w) { i.width = p.w; i.height = p.h; }
    i.onerror = () => pic.replaceChildren(el('span', '', 'ছবি পাওয়া যায়নি'));
    i.src = p.img;
    pic.append(i);
  } else pic.append(el('span', '', 'ছবি নেই'));
  pic.onclick = () => view(p);
  const c = el('button', 'copy');
  c.append(icon('copy'), 'প্রম্পট কপি');
  c.onclick = () => copy(p);
  const e = el('button', 'icon');
  e.append(icon('edit'));
  e.title = 'এডিট'; e.setAttribute('aria-label', 'এডিট: ' + nameOf(p));
  e.onclick = () => edit(p);
  row.append(c, e);
  body.append(el('h2', '', nameOf(p)));
  if (p.cat) body.append(el('span', 'tag', p.cat));
  body.append(el('p', '', p.prompt || 'প্রম্পট লেখা হয়নি'), row);
  a.append(pic, body);
  return a;
}

async function copy(p) {
  try { await navigator.clipboard.writeText(p.prompt); toast('✓ প্রম্পট কপি হয়েছে'); }
  catch { view(p); getSelection().selectAllChildren($('vtext')); toast('লেখা সিলেক্ট করা আছে, Ctrl+C চাপুন'); }
}

function view(p) {
  current = p; armed = false;
  $('vdel').textContent = 'মুছুন';
  $('vdel').classList.remove('armed');
  $('view').classList.toggle('noimg', !p.img);
  $('vimg').parentElement.hidden = !p.img;
  if (p.img) $('vimg').src = p.img;
  $('vn').textContent = nameOf(p);
  $('vc').textContent = p.cat;
  // [208]-style parts are the ones people replace with their own numbers
  $('vtext').replaceChildren(...(p.prompt || 'প্রম্পট লেখা হয়নি').split(/(\[[^\[\]\n]{1,60}\])/).map((t, i) => (i % 2 ? el('mark', '', t) : t)));
  if (!$('view').open) $('view').showModal();
}

function edit(p) {
  if (busy) return;
  $('view').close();
  editing = p || null; picked = null;
  $('err').textContent = '';
  $('ft').textContent = p ? 'প্রম্পট এডিট' : 'নতুন প্রম্পট';
  $('prompt').value = p?.prompt || '';
  $('name').value = p?.name || '';
  $('cat').value = p?.cat || cat;
  $('cl').replaceChildren(...[...new Set([...cats(), ...TYPES])].map(c => {
    const o = el('option'); o.value = c; return o;
  }));
  preview(p?.img || '');
  if (!$('form').open) $('form').showModal();
  $('prompt').focus();
}

function preview(u) {
  $('prev').hidden = !u;
  if (u) $('prev').src = u;
  $('dt').textContent = u ? 'ছবি বদলাতে নতুন ছবি দিন' : 'প্রিভিউ ছবি দিন';
}

const toBlob = (canvas, type) => new Promise(r => canvas.toBlob(r, type, .88));

async function take(file) {
  if (!file || busy) return;
  if (!$('form').open) edit();
  $('err').textContent = '';
  $('save').disabled = true; // saving before the image is ready would drop it
  try {
    const m = await createImageBitmap(file), k = Math.min(1, 1800 / Math.max(m.width, m.height));
    let b = file, w = m.width, h = m.height;
    if (k < 1 || file.size > 2e6 || !/^image\/(png|jpeg|webp|gif)$/.test(file.type)) {
      w = Math.max(1, Math.round(w * k)); h = Math.max(1, Math.round(h * k));
      const c = el('canvas'); c.width = w; c.height = h;
      c.getContext('2d').drawImage(m, 0, 0, w, h);
      b = await toBlob(c, 'image/webp');
      if (b?.type !== 'image/webp') b = await toBlob(c, 'image/jpeg'); // Safari cannot write WebP
    }
    if (!b || b.size > MAX_UPLOAD) throw 0;
    picked = { b, w, h };
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    preview(previewUrl = URL.createObjectURL(b));
  } catch { $('err').textContent = 'এই ছবিটি নেওয়া যায়নি। JPG, PNG বা WebP দিন।'; }
  $('save').disabled = false;
}

async function save(e) {
  e.preventDefault();
  if (busy) return;
  const old = editing, prompt = $('prompt').value.trim();
  if (!prompt && !picked && !old?.img) { $('err').textContent = 'প্রম্পট অথবা ছবি, অন্তত একটি দিন।'; return; }
  busy = true;
  $('save').disabled = true; $('save').textContent = 'সেভ হচ্ছে…'; $('err').textContent = '';
  try {
    const d = { prompt, name: $('name').value.trim(), cat: $('cat').value.trim(), img: old?.img || '', w: old?.w || 0, h: old?.h || 0 };
    if (picked) {
      picked.url ||= (await api('upload', { method: 'POST', headers: { 'Content-Type': picked.b.type }, body: picked.b })).url;
      Object.assign(d, { img: picked.url, w: picked.w, h: picked.h });
    }
    const row = await (old ? send('PUT', 'prompts?id=' + encodeURIComponent(old.id), d) : send('POST', 'prompts', d));
    items = old ? items.map(p => (p.id === row.id ? row : p)) : [row, ...items];
    draw();
    $('form').close();
    toast('✓ সেভ হয়েছে');
  } catch (x) {
    $('err').textContent = 'সেভ হয়নি। ' + x.message;
  }
  busy = false;
  $('save').disabled = false; $('save').textContent = 'সেভ করুন';
}

$('add').onclick = $('add2').onclick = () => edit();
$('q').oninput = draw;
$('f').onsubmit = save;
$('cancel').onclick = () => { if (!busy) $('form').close(); };
$('form').oncancel = e => { if (busy) e.preventDefault(); };
$('file').onchange = e => { take(e.target.files[0]); e.target.value = ''; };
$('view').onclick = e => { if (e.target === $('view')) $('view').close(); }; // the backdrop
$('vimg').onerror = () => { $('vimg').parentElement.hidden = true; $('view').classList.add('noimg'); };
$('vclose').onclick = () => $('view').close();
$('vcopy').onclick = () => copy(current);
$('vedit').onclick = () => edit(current);
$('vdel').onclick = async () => {
  if (!armed) { armed = true; $('vdel').classList.add('armed'); $('vdel').textContent = 'নিশ্চিত? আবার চাপুন'; return; }
  const p = current;
  $('vdel').disabled = true;
  try {
    await api('prompts?id=' + encodeURIComponent(p.id), { method: 'DELETE' });
    items = items.filter(i => i.id !== p.id);
    $('view').close(); draw(); toast('মুছে ফেলা হয়েছে');
  } catch (x) { toast('মোছা যায়নি। ' + x.message); }
  $('vdel').disabled = false;
};

addEventListener('paste', e => {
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
  if (f) { e.preventDefault(); take(f); }
});

$('grid').replaceChildren(...Array.from({ length: 4 }, () => {
  const a = el('article', 'ghost'), b = el('div', 'body');
  a.setAttribute('aria-hidden', 'true');
  b.append(el('i'), el('i'));
  a.append(el('div', 'pic'), b);
  return a;
}));
api('prompts').then(rows => { items = rows; ready = true; draw(); }, x => {
  $('grid').replaceChildren(); $('empty').hidden = false;
  $('eh').textContent = 'প্রম্পট লোড হয়নি'; $('ep').textContent = x.message;
});
