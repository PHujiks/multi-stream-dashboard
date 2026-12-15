// Kick: official public API (free Client ID + Secret from kick.com developer settings)
// for live status and viewers. The follower count is not in the official API,
// so it is read from Kick's public website endpoint when that is reachable.
import { httpJson, toUrl, TTLCache, num, cleanHandle } from './util.js';

const cache = new TTLCache();
let token = null;

export function parseKick(input) {
  const raw = String(input || '').trim();
  if (/^@?[a-zA-Z0-9_-]{2,30}$/.test(raw)) return { slug: cleanHandle(raw).toLowerCase() };
  const u = toUrl(raw);
  if (!u || !/kick\.com$/.test(u.hostname.replace(/^www\./, ''))) return null;
  const first = u.pathname.split('/').filter(Boolean)[0];
  if (!first) return null;
  return { slug: first.toLowerCase() };
}

async function getToken(cfg) {
  if (token && token.id === cfg.kickClientId && Date.now() < token.exp) return token.value;
  const body = new URLSearchParams({
    client_id: cfg.kickClientId,
    client_secret: cfg.kickClientSecret,
    grant_type: 'client_credentials',
  });
  const r = await httpJson('https://id.kick.com/oauth/token', {
    method: 'POST',
    body,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });
  token = { value: r.access_token, exp: Date.now() + ((r.expires_in || 3600) - 300) * 1000, id: cfg.kickClientId };
  return token.value;
}

async function official(path, cfg) {
  const t = await getToken(cfg);
  try {
    return await httpJson(`https://api.kick.com/public/v1/${path}`, {
      headers: { Authorization: `Bearer ${t}`, Accept: 'application/json' },
    });
  } catch (e) {
    if (e.status === 401) token = null;
    throw e;
  }
}

async function websiteChannel(slug) {
  return httpJson(`https://kick.com/api/v2/channels/${encodeURIComponent(slug)}`, {
    headers: { Accept: 'application/json', Referer: 'https://kick.com/' },
    timeout: 8000,
  });
}

export async function getKick(source, cfg, force) {
  const ref = parseKick(source.videoLink || source.channel);
  if (!ref) return { status: 'error', message: "That doesn't look like a Kick channel link." };
  const hasKeys = cfg.kickClientId && cfg.kickClientSecret;

  const ck = 'kick:' + ref.slug;
  const hit = !force && cache.get(ck);
  if (hit) return hit;

  // 1) Public website endpoint: has viewers AND followers, no keys needed.
  let web = null;
  try { web = await websiteChannel(ref.slug); } catch (e) {
    if (e.status === 404) return { status: 'error', message: `Kick channel "${ref.slug}" not found.` };
  }

  // 2) Official API for live status and viewers.
  let off = null;
  if (hasKeys) {
    try {
      const r = await official(`channels?slug=${encodeURIComponent(ref.slug)}`, cfg);
      off = r?.data?.[0] || null;
    } catch (e) {
      if (!web) throw e;
    }
  }

  if (!web && !off) {
    return hasKeys
      ? { status: 'error', message: `Kick channel "${ref.slug}" not found.` }
      : { status: 'needs_key', message: "Kick blocked the keyless request. Add a free Kick Client ID and Secret in Settings." };
  }

  const ls = web?.livestream || null;
  const st = off?.stream || null;
  const isLive = st ? !!st.is_live : !!ls?.is_live;
  const result = {
    channelName: web?.user?.username || off?.slug || ref.slug,
    avatar: web?.user?.profile_pic || null,
    channelUrl: `https://kick.com/${ref.slug}`,
    followers: web ? num(web.followers_count ?? web.followersCount) : null,
    followersLabel: 'Followers',
    followersNote: web ? undefined : "Kick's official API doesn't share follower counts, and the website endpoint was blocked.",
    likes: null,
    likesNote: 'Kick has no likes.',
    members: num(web?.subscriber_count ?? null),
    membersLabel: 'Subs',
    membersNote: 'Kick does not publish subscriber counts.',
  };
  if (result.members === null) delete result.membersLabel;

  if (!isLive) {
    const out = { ...result, status: 'offline', message: 'Not live right now.' };
    return cache.set(ck, out, 8e3);
  }
  const out = {
    ...result,
    status: 'live',
    title: off?.stream_title || ls?.session_title || 'Live on Kick',
    category: off?.category?.name || ls?.categories?.[0]?.name,
    thumbnail: st?.thumbnail || ls?.thumbnail?.url || ls?.thumbnail?.src || null,
    url: `https://kick.com/${ref.slug}`,
    startedAt: st?.start_time || (ls?.start_time ? ls.start_time.replace(' ', 'T') + 'Z' : null),
    viewers: num(st?.viewer_count ?? ls?.viewer_count ?? ls?.viewers),
  };
  return cache.set(ck, out, 8e3);
}

export function clearKick() { cache.clear(); }
