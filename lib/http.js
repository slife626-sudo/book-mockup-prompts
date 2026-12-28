export const json = (data, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

export const fail = (message, status = 400) => json({ error: message }, status);

// Setup mistakes get named, so the owner can fix them without reading the logs.
function explain(e) {
  const m = String(e?.message || '');
  const redeploy = ' তারপর Redeploy করুন।';
  if (m.includes('DATABASE_URL')) return 'Neon ডেটাবেস যুক্ত নেই। Vercel-এর Storage ট্যাব থেকে Neon যুক্ত করুন,' + redeploy;
  if (/No blob credentials|no storeId/i.test(m)) return 'Vercel Blob যুক্ত নেই। Storage ট্যাব থেকে Public Blob store যুক্ত করুন,' + redeploy;
  if (/private/i.test(m) && m.startsWith('Vercel Blob:')) return 'Blob store-টি Private। নতুন একটি Public Blob store বানিয়ে যুক্ত করুন,' + redeploy;
  if (m.startsWith('Vercel Blob:')) return 'ছবি রাখা যায়নি। ' + m;
  return `সার্ভারে সমস্যা হয়েছে${e?.code ? ` (কোড ${e.code})` : ''}। একটু পরে আবার চেষ্টা করুন।`;
}

export const open = fn => async req => {
  try {
    return await fn(req);
  } catch (e) {
    console.error(e);
    return fail(explain(e), 500);
  }
};
