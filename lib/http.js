export const json = (data, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

export const fail = (message, status = 400) => json({ error: message }, status);

export const open = fn => async req => {
  try {
    return await fn(req);
  } catch (e) {
    console.error(e);
    return fail('সার্ভারে সমস্যা হয়েছে। একটু পরে আবার চেষ্টা করুন।', 500);
  }
};
