// Demo mode: realistic, moving numbers so the UI can be previewed without keys.
const state = new Map();

const SEED = {
  youtube: { title: 'Ranked grind to Champion | !discord !socials', channelName: 'NovaPlays', viewers: 4210, followers: 1230000, likes: 8120, members: null, color: '#ff3b3b' },
  twitch: { title: 'Ranked grind to Champion | 12h stream day 3', channelName: 'novaplays', viewers: 6875, followers: 482113, likes: null, members: null, color: '#9146ff' },
  kick: { title: 'RANKED GRIND w/ chat | !giveaway', channelName: 'novaplays', viewers: 1932, followers: 98412, likes: null, members: null, color: '#53fc18' },
  tiktok: { title: 'Road to Champion 🔥 come hang', channelName: 'NovaPlays', viewers: 2460, followers: 2310450, likes: 184330, members: null, color: '#25f4ee' },
};

const NOTES = {
  youtube: { followersLabel: 'Subscribers', followersNote: 'YouTube rounds public subscriber counts.', membersNote: 'Members are only visible to the channel owner.' },
  twitch: { followersLabel: 'Followers', likesNote: 'Twitch has no likes.', membersNote: "Subscriber count needs the streamer's own Twitch login." },
  kick: { followersLabel: 'Followers', likesNote: 'Kick has no likes.', membersNote: 'Kick does not publish subscriber counts.' },
  tiktok: { followersLabel: 'Followers', membersNote: 'TikTok does not publish member counts.' },
};

function thumb(platform, title, color) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1b1430"/><stop offset="1" stop-color="${color}"/></linearGradient></defs>
<rect width="640" height="360" fill="url(#g)"/><circle cx="520" cy="80" r="140" fill="#ffffff" opacity=".06"/>
<circle cx="90" cy="330" r="160" fill="#000" opacity=".18"/>
<text x="40" y="300" font-family="Segoe UI,Arial" font-weight="800" font-size="44" fill="#fff" opacity=".92">${platform.toUpperCase()} LIVE</text></svg>`;
  return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
}

export function demoStats(source) {
  const p = source.platform;
  let s = state.get(source.id);
  if (!s) {
    const seed = SEED[p];
    s = { ...seed, startedAt: new Date(Date.now() - (60 + Math.random() * 120) * 60e3).toISOString() };
    state.set(source.id, s);
  }
  const jitter = (n, pct) => Math.max(0, Math.round(n + n * pct * (Math.random() - 0.45)));
  s.viewers = jitter(s.viewers, 0.03);
  if (s.likes !== null) s.likes += Math.round(Math.random() * 40);
  if (p !== 'youtube') s.followers += Math.round(Math.random() * 6);
  return {
    status: 'live',
    title: s.title,
    channelName: s.channelName,
    avatar: null,
    thumbnail: thumb(p, s.title, s.color),
    url: '#',
    channelUrl: '#',
    startedAt: s.startedAt,
    viewers: s.viewers,
    followers: s.followers,
    likes: s.likes,
    members: s.members,
    ...NOTES[p],
  };
}
