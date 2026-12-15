// TikTok: there is no official public API for live stats. This uses the
// open-source "tiktok-live-connector" library, which joins the live room the
// same way the TikTok website does and receives viewer/like updates in real time.
// It can break when TikTok changes things; update the package if it stops working.
import { toUrl, num, cleanHandle } from './util.js';

let lib = null;
async function loadLib() {
  if (lib) return lib;
  try { lib = await import('tiktok-live-connector'); } catch { lib = false; }
  return lib;
}

const rooms = new Map(); // username -> room state

export function parseTikTok(input) {
  const raw = String(input || '').trim();
  if (/^@?[\w.]{2,30}$/.test(raw)) return { user: cleanHandle(raw).toLowerCase() };
  const u = toUrl(raw);
  if (!u || !/tiktok\.com$/.test(u.hostname.replace(/^www\.|^m\./, ''))) return null;
  const seg = u.pathname.split('/').filter(Boolean).find((p) => p.startsWith('@'));
  return seg ? { user: cleanHandle(seg).toLowerCase() } : null;
}

const pick = (...vals) => vals.find((v) => v !== undefined && v !== null && v !== '');

function applyRoomInfo(room, info) {
  const d = info?.data ?? info ?? {};
  const owner = d.owner || {};
  room.title = pick(d.title, room.title);
  room.channelName = pick(owner.nickname, owner.display_id, room.channelName);
  room.avatar = pick(owner.avatar_thumb?.url_list?.[0], owner.avatar_medium?.url_list?.[0], room.avatar);
  room.thumbnail = pick(d.cover?.url_list?.[0], room.thumbnail);
  room.followers = num(pick(owner.follow_info?.follower_count, room.followers));
  room.viewers = num(pick(d.user_count, d.stats?.user_count_composition?.total, room.viewers));
  room.likes = num(pick(d.like_count, d.stats?.like_count, room.likes));
  if (d.create_time) room.startedAt = new Date(Number(d.create_time) * 1000).toISOString();
  if (d.status === 4) room.live = false;
}

async function connect(room, cfg) {
  const L = await loadLib();
  if (!L) { room.error = 'TikTok support is not installed. Run "npm install" in the app folder.'; return; }
  room.connecting = true;
  room.error = null;
  try {
    if (room.conn) { try { await room.conn.disconnect(); } catch { /* ignore */ } }
    const opts = { processInitialData: false, enableExtendedGiftInfo: false };
    if (cfg.tiktokSignApiKey) opts.apiKey = cfg.tiktokSignApiKey;
    const conn = new L.TikTokLiveConnection(room.user, opts);
    room.conn = conn;
    conn.on('roomUser', (m) => { room.viewers = num(pick(m.total, m.viewerCount, room.viewers)); room.updatedAt = Date.now(); });
    conn.on('like', (m) => { room.likes = num(pick(m.total, m.totalLikeCount, room.likes)); room.updatedAt = Date.now(); });
    conn.on('follow', () => { if (room.followers !== null) room.followers += 1; });
    conn.on('streamEnd', () => { room.live = false; });
    conn.on('disconnected', () => { room.connected = false; });
    const state = await conn.connect();
    applyRoomInfo(room, state.roomInfo || conn.roomInfo);
    room.live = room.live !== false;
    room.connected = true;
    room.lastOfflineCheck = 0;
  } catch (e) {
    const name = e?.constructor?.name || e?.name || '';
    if (/Offline/i.test(name) || /offline|not.*live/i.test(e?.message || '')) {
      room.live = false;
      room.lastOfflineCheck = Date.now();
    } else if (/rate/i.test(name + e?.message)) {
      room.error = 'TikTok sign server rate-limited. Wait a minute, or add an Euler Stream key in Settings.';
    } else {
      room.error = 'Could not reach the TikTok live room: ' + String(e?.message || e).split('\n')[0];
    }
    room.connected = false;
  } finally {
    room.connecting = false;
  }
}

export async function getTikTok(source, cfg, force) {
  const ref = parseTikTok(source.videoLink || source.channel);
  if (!ref) return { status: 'error', message: "That doesn't look like a TikTok profile or live link." };
  let room = rooms.get(ref.user);
  if (!room) {
    room = { user: ref.user, live: null, viewers: null, likes: null, followers: null };
    rooms.set(ref.user, room);
  }

  const offlineStale = room.live === false && Date.now() - (room.lastOfflineCheck || 0) > 60e3;
  if (force && room.connected && room.conn) {
    // Manual refresh while connected: re-read the room's official counters.
    try { applyRoomInfo(room, await room.conn.fetchRoomInfo()); } catch { /* keep live values */ }
  } else if (!room.connecting && (force || (!room.connected && (room.live !== false || offlineStale)))) {
    room.live = null;
    const p = connect(room, cfg);
    // Wait up to 12s for the first connect so the first load shows real numbers.
    await Promise.race([p, new Promise((r) => setTimeout(r, 12000))]);
  }

  const base = {
    channelName: room.channelName || '@' + ref.user,
    avatar: room.avatar || null,
    channelUrl: `https://www.tiktok.com/@${ref.user}`,
    followers: room.followers,
    followersLabel: 'Followers',
    likes: room.likes,
    members: null,
    membersNote: 'TikTok does not publish subscriber/member counts.',
  };
  if (room.error) return { ...base, status: 'error', message: room.error };
  if (room.connecting) return { ...base, status: 'connecting', message: 'Joining the TikTok live room...' };
  if (room.live === false) return { ...base, status: 'offline', message: 'Not live right now.' };
  return {
    ...base,
    status: 'live',
    title: room.title || 'TikTok LIVE',
    thumbnail: room.thumbnail || room.avatar,
    url: `https://www.tiktok.com/@${ref.user}/live`,
    startedAt: room.startedAt || null,
    viewers: room.viewers,
  };
}

export async function clearTikTok() {
  for (const r of rooms.values()) { try { await r.conn?.disconnect(); } catch { /* ignore */ } }
  rooms.clear();
}
