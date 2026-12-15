// Shared helpers: URL parsing, HTTP with timeouts, tiny TTL cache.

export const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

export async function http(url, opts = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), opts.timeout ?? 12000);
  try {
    const res = await fetch(url, {
      ...opts,
      headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', ...(opts.headers || {}) },
      signal: ctrl.signal,
    });
    return res;
  } finally {
    clearTimeout(t);
  }
}

export async function httpJson(url, opts = {}) {
  const res = await http(url, opts);
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { /* not json */ }
  if (!res.ok) {
    const msg = body?.error?.message || body?.message || `${res.status} ${res.statusText}`;
    const err = new Error(msg);
    err.status = res.status;
    err.body = body;
    throw err;
  }
  return body;
}

export class TTLCache {
  constructor() { this.map = new Map(); }
  get(key) {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    if (Date.now() > hit.exp) { this.map.delete(key); return undefined; }
    return hit.val;
  }
  set(key, val, ttlMs) { this.map.set(key, { val, exp: Date.now() + ttlMs }); return val; }
  delete(key) { this.map.delete(key); }
  clear() { this.map.clear(); }
}

export function toUrl(input) {
  let s = String(input || '').trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s.replace(/^\/+/, '');
  try { return new URL(s); } catch { return null; }
}

export function num(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Work out which platform a link belongs to (used for auto-detect). */
export function detectPlatform(input) {
  const s = String(input || '').toLowerCase();
  if (/youtube\.com|youtu\.be/.test(s)) return 'youtube';
  if (/twitch\.tv/.test(s)) return 'twitch';
  if (/kick\.com/.test(s)) return 'kick';
  if (/tiktok\.com/.test(s)) return 'tiktok';
  return null;
}

/** Strip a leading @ and anything after the first path segment. */
export function cleanHandle(s) {
  return String(s || '').trim().replace(/^@/, '').split(/[/?#]/)[0];
}
