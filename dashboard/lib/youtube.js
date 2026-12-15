// YouTube: YouTube Data API v3 (free API key) for stats.
// Finding the current live video uses the public /live page first (free),
// and falls back to the search API (costs 100 quota units) only if that fails.
import { http, httpJson, toUrl, TTLCache, num } from './util.js';

const API = 'https://www.googleapis.com/youtube/v3';
const cache = new TTLCache();
const YT_COOKIE = 'CONSENT=YES+cb; SOCS=CAI';

export function parseYouTube(input) {
  const raw = String(input || '').trim();
  if (/^@[\w.-]+$/.test(raw)) return { handle: raw };
  if (/^UC[\w-]{22}$/.test(raw)) return { channelId: raw };
  const u = toUrl(raw);
  if (!u) return null;
  const host = u.hostname.replace(/^www\.|^m\./, '');
  if (host === 'youtu.be') return { videoId: u.pathname.slice(1).split('/')[0] };
  if (!/youtube\.com$/.test(host)) return null;
  const v = u.searchParams.get('v');
  if (v) return { videoId: v };
  const parts = u.pathname.split('/').filter(Boolean);
  if (!parts.length) return null;
  if (['live', 'shorts', 'embed'].includes(parts[0]) && parts[1]) return { videoId: parts[1] };
  if (parts[0] === 'channel' && parts[1]) return { channelId: parts[1] };
  if (parts[0].startsWith('@')) return { handle: decodeURIComponent(parts[0]) };
  if (parts[0] === 'user' && parts[1]) return { user: parts[1] };
  if (parts[0] === 'c' && parts[1]) return { custom: u.origin + '/c/' + parts[1] };
  return { custom: u.origin + '/' + parts[0] };
}

async function api(path, params, key) {
  const qs = new URLSearchParams({ ...params, key });
  return httpJson(`${API}/${path}?${qs}`);
}

async function resolveChannelId(ref, key) {
  if (ref.channelId) return ref.channelId;
  const ck = 'chan:' + JSON.stringify(ref);
  const hit = cache.get(ck);
  if (hit) return hit;
  let id = null;
  if (ref.handle) {
    const r = await api('channels', { part: 'id', forHandle: ref.handle }, key);
    id = r?.items?.[0]?.id;
  } else if (ref.user) {
    const r = await api('channels', { part: 'id', forUsername: ref.user }, key);
    id = r?.items?.[0]?.id;
  }
  if (!id && (ref.custom || ref.user)) {
    // Old-style /c/ links: read the channel id from the public page.
    const res = await http(ref.custom || `https://www.youtube.com/user/${ref.user}`, { headers: { Cookie: YT_COOKIE } });
    const html = await res.text();
    id = html.match(/"(?:channelId|externalId)":"(UC[\w-]{22})"/)?.[1] || null;
  }
  if (!id) throw new Error('YouTube channel not found. Check the link.');
  return cache.set(ck, id, 24 * 3600e3);
}

/** Returns the id of the channel's current live video, or null if not live. */
async function findLiveVideo(channelId, key, force) {
  const ck = 'live:' + channelId;
  if (!force) {
    const hit = cache.get(ck);
    if (hit !== undefined) return hit;
  }
  let videoId = null;
  let scraped = false;
  try {
    const res = await http(`https://www.youtube.com/channel/${channelId}/live`, { headers: { Cookie: YT_COOKIE } });
    const html = await res.text();
    if (html.includes('ytInitialData') || html.includes('ytInitialPlayerResponse')) {
      scraped = true;
      const canon = html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/);
      if (canon && /"isLiveNow":true|"isLive":true/.test(html)) videoId = canon[1];
    }
  } catch { /* fall through to API */ }
  if (!scraped) {
    const r = await api('search', { part: 'id', channelId, eventType: 'live', type: 'video', maxResults: '1' }, key);
    videoId = r?.items?.[0]?.id?.videoId || null;
  }
  // Re-check for a new stream every 2 min while offline, every 5 min while live.
  return cache.set(ck, videoId, videoId ? 5 * 60e3 : 2 * 60e3);
}

function bestThumb(t = {}) {
  return (t.maxres || t.standard || t.high || t.medium || t.default || {}).url || null;
}

export async function getYouTube(source, cfg, force) {
  const key = cfg.youtubeApiKey;
  if (!key) return { status: 'needs_key', message: 'Add a free YouTube Data API key in Settings.' };

  const fromVideo = source.videoLink ? parseYouTube(source.videoLink) : null;
  const ref = parseYouTube(source.channel || source.videoLink);
  if (!ref) return { status: 'error', message: "That doesn't look like a YouTube link." };

  let videoId = fromVideo?.videoId || ref.videoId || null;
  let channelId = null;
  if (!videoId) {
    channelId = await resolveChannelId(ref, key);
    videoId = await findLiveVideo(channelId, key, force);
  }

  // Channel-only info (when offline we still show the channel and its subscribers).
  let video = null;
  if (videoId) {
    const vk = 'vid:' + videoId;
    video = (!force && cache.get(vk)) || null;
    if (!video) {
      const r = await api('videos', { part: 'snippet,statistics,liveStreamingDetails', id: videoId }, key);
      video = r?.items?.[0] || null;
      if (video) cache.set(vk, video, 25e3);
    }
    if (!video) return { status: 'needs_video_link', message: 'That video could not be found.' };
    channelId = video.snippet.channelId;
  }

  const ckey = 'chstat:' + channelId;
  let channel = (!force && cache.get(ckey)) || null;
  if (!channel) {
    const r = await api('channels', { part: 'snippet,statistics', id: channelId }, key);
    channel = r?.items?.[0] || null;
    if (channel) cache.set(ckey, channel, 60e3);
  }

  const base = {
    channelName: channel?.snippet?.title || video?.snippet?.channelTitle || 'YouTube channel',
    avatar: bestThumb(channel?.snippet?.thumbnails),
    channelUrl: `https://www.youtube.com/channel/${channelId}`,
    followers: channel?.statistics?.hiddenSubscriberCount ? null : num(channel?.statistics?.subscriberCount),
    followersLabel: 'Subscribers',
    followersNote: 'YouTube rounds public subscriber counts (e.g. 1.23M).',
    likes: null,
    members: null,
    membersNote: 'Members are only visible to the channel owner when signed in with Google.',
  };

  const isLive = video && video.snippet.liveBroadcastContent === 'live';
  if (!isLive) {
    if (source.videoLink || ref.videoId) {
      return { ...base, status: 'offline', message: 'That video is not live right now.' };
    }
    return { ...base, status: 'offline', message: 'Not live right now. If he is live, paste the live video link.' };
  }

  const lsd = video.liveStreamingDetails || {};
  return {
    ...base,
    status: 'live',
    title: video.snippet.title,
    thumbnail: bestThumb(video.snippet.thumbnails),
    url: `https://www.youtube.com/watch?v=${videoId}`,
    startedAt: lsd.actualStartTime || null,
    viewers: num(lsd.concurrentViewers),
    likes: video.statistics?.likeCount !== undefined ? num(video.statistics.likeCount) : null,
    likesNote: video.statistics?.likeCount === undefined ? 'Likes are hidden on this video.' : undefined,
  };
}

export function clearYouTube() { cache.clear(); }
