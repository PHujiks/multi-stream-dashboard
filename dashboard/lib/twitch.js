// Twitch: official Helix API with an app access token (free Client ID + Secret).
import { httpJson, toUrl, TTLCache, num, cleanHandle } from './util.js';

const cache = new TTLCache();
let token = null; // { value, exp, id }

export function parseTwitch(input) {
  const raw = String(input || '').trim();
  if (/^@?[a-zA-Z0-9_]{3,25}$/.test(raw)) return { login: cleanHandle(raw).toLowerCase() };
  const u = toUrl(raw);
  if (!u || !/twitch\.tv$/.test(u.hostname.replace(/^www\.|^m\./, ''))) return null;
  const first = u.pathname.split('/').filter(Boolean)[0];
  if (!first || ['videos', 'directory', 'search'].includes(first)) return null;
  return { login: first.toLowerCase() };
}

async function getToken(cfg) {
  const id = cfg.twitchClientId;
  if (token && token.id === id && Date.now() < token.exp) return token.value;
  const body = new URLSearchParams({
    client_id: cfg.twitchClientId,
    client_secret: cfg.twitchClientSecret,
    grant_type: 'client_credentials',
  });
  const r = await httpJson('https://id.twitch.tv/oauth2/token', { method: 'POST', body });
  token = { value: r.access_token, exp: Date.now() + (r.expires_in - 300) * 1000, id };
  return token.value;
}

async function helix(path, cfg) {
  const t = await getToken(cfg);
  try {
    return await httpJson(`https://api.twitch.tv/helix/${path}`, {
      headers: { 'Client-Id': cfg.twitchClientId, Authorization: `Bearer ${t}` },
    });
  } catch (e) {
    if (e.status === 401) { token = null; }
    throw e;
  }
}

export async function getTwitch(source, cfg, force) {
  if (!cfg.twitchClientId || !cfg.twitchClientSecret) {
    return { status: 'needs_key', message: 'Add a free Twitch Client ID and Secret in Settings.' };
  }
  const ref = parseTwitch(source.videoLink || source.channel);
  if (!ref) return { status: 'error', message: "That doesn't look like a Twitch channel link." };

  const uk = 'user:' + ref.login;
  let user = cache.get(uk);
  if (!user) {
    const r = await helix(`users?login=${encodeURIComponent(ref.login)}`, cfg);
    user = r?.data?.[0];
    if (!user) return { status: 'error', message: `Twitch channel "${ref.login}" not found.` };
    cache.set(uk, user, 6 * 3600e3);
  }

  const sk = 'stats:' + user.id;
  let stats = (!force && cache.get(sk)) || null;
  if (!stats) {
    const [streams, followers] = await Promise.all([
      helix(`streams?user_id=${user.id}`, cfg),
      helix(`channels/followers?broadcaster_id=${user.id}&first=1`, cfg),
    ]);
    stats = { stream: streams?.data?.[0] || null, followers: num(followers?.total) };
    cache.set(sk, stats, 8e3);
  }

  const base = {
    channelName: user.display_name,
    avatar: user.profile_image_url,
    channelUrl: `https://www.twitch.tv/${user.login}`,
    followers: stats.followers,
    followersLabel: 'Followers',
    likes: null,
    likesNote: 'Twitch has no likes.',
    members: null,
    membersNote: "Subscriber count needs the streamer's own Twitch login.",
  };
  if (!stats.stream) return { ...base, status: 'offline', message: 'Not live right now.' };
  const s = stats.stream;
  return {
    ...base,
    status: 'live',
    title: s.title,
    category: s.game_name,
    thumbnail: s.thumbnail_url.replace('{width}', '640').replace('{height}', '360') + `?t=${Math.floor(Date.now() / 60e3)}`,
    url: `https://www.twitch.tv/${user.login}`,
    startedAt: s.started_at,
    viewers: num(s.viewer_count),
  };
}

export function clearTwitch() { cache.clear(); }
