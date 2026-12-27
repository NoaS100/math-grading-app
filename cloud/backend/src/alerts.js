// Alerts on errors (D3), without student data: what failed is said by its kind only (the route's pattern, the job's
// kind, the error's code and name), never a message, a path with ids, a name or a prompt. To BODEKET_ALERT_URL (a webhook
// that takes JSON, e.g. a chat channel's), at most once in ten minutes per kind, with how many times it happened.
const EVERY = 10 * 60e3;

/** the alert's text: kinds only. Hebrew letters, digits and anything that looks like an id are removed from what is left */
export function scrub(x) {
  return String(x ?? '').replace(/[\u0590-\u05FF]+/g, '…').replace(/\b[a-z0-9]{10,}\b/gi, '…').replace(/\d+/g, '#').slice(0, 120);
}

export function alerter({ url, fetchImpl = globalThis.fetch, now = () => Date.now(), log = console.error } = {}) {
  const seen = new Map();                                          // kind → { last, count }
  return async function alert({ where, code, name }) {
    const kind = `${scrub(where)} · ${scrub(code || name || 'error')}`, s = seen.get(kind) || { last: -Infinity, count: 0 };
    s.count++; seen.set(kind, s);
    if (now() - s.last < EVERY) return false;
    const body = { app: 'bodeket', kind, times: s.count, at: new Date(now()).toISOString() };
    s.last = now(); s.count = 0;
    if (!url) { log('alert', JSON.stringify(body)); return true; }
    try { await fetchImpl(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: `בודקת: ${body.kind} (${body.times})`, ...body }) }); } catch (e) { log('alert not sent', e?.code || e?.name); }
    return true;
  };
}
