// Multi-Stream Dashboard: front end. Talks only to the local server with relative URLs.

const PLATFORMS = {
  youtube: { name: 'YouTube', short: 'YT', color: '#ff0033', hint: 'youtube.com/@yourchannel', videoHint: 'youtube.com/watch?v=… or youtube.com/live/…' },
  twitch: { name: 'Twitch', short: 'TW', color: '#9146ff', hint: 'twitch.tv/yourchannel', videoHint: 'twitch.tv/yourchannel' },
  kick: { name: 'Kick', short: 'Kick', color: '#53fc18', hint: 'kick.com/yourchannel', videoHint: 'kick.com/yourchannel' },
  tiktok: { name: 'TikTok', short: 'TT', color: '#25f4ee', hint: 'tiktok.com/@yourname', videoHint: 'tiktok.com/@yourname/live' },
};
const ORDER = ['twitch', 'youtube', 'kick', 'tiktok'];
// Colours for the viewer split bar on the purple card (Twitch purple would vanish there).
const BAR = { twitch: '#e2d1ff', youtube: '#ff2d55', kick: '#53fc18', tiktok: '#25f4ee' };
const POLL_MS = 10000;

const LOGOS = {
  youtube: `<svg class="logo" viewBox="0 0 48 48" style="stroke:none"><rect x="2" y="9" width="44" height="30" rx="9" fill="#ff0033"/><path d="M20 17.5v13l11-6.5z" fill="#fff"/></svg>`,
  twitch: `<svg class="logo" viewBox="0 0 48 48" style="stroke:none"><rect width="48" height="48" rx="12" fill="#9146ff"/><path d="M14 9l-3 6v22h7v4h4l4-4h6l8-8V9z" fill="#fff"/><path d="M17 12h20v15l-5 5h-7l-4 4v-4h-4z" fill="#9146ff"/><path d="M26 17h3v8h-3zM33 17h3v8h-3z" fill="#fff"/></svg>`,
  kick: `<svg class="logo" viewBox="0 0 48 48" style="stroke:none"><rect width="48" height="48" rx="12" fill="#0b0b0b"/><path d="M12 11h8v7h3v-3h3v-4h9v9h-3v3h-3v2h3v3h3v9h-9v-4h-3v-3h-3v7h-8z" fill="#53fc18"/></svg>`,
  tiktok: `<svg class="logo" viewBox="0 0 48 48" style="stroke:none"><rect width="48" height="48" rx="12" fill="#000"/><g transform="translate(1.2 0.8)"><path d="M27 10h5c.4 3.6 2.7 6 6 6.3v5c-2.3 0-4.3-.7-6-1.9v9.4c0 5.3-4.2 9.2-9.2 9.2S13.6 34 13.6 29s4.4-9.3 9.6-8.8v5.3a3.9 3.9 0 1 0 3.8 3.9z" fill="#25f4ee"/></g><g transform="translate(-1 -0.6)"><path d="M27 10h5c.4 3.6 2.7 6 6 6.3v5c-2.3 0-4.3-.7-6-1.9v9.4c0 5.3-4.2 9.2-9.2 9.2S13.6 34 13.6 29s4.4-9.3 9.6-8.8v5.3a3.9 3.9 0 1 0 3.8 3.9z" fill="#fe2c55"/></g><path d="M27 10h5c.4 3.6 2.7 6 6 6.3v5c-2.3 0-4.3-.7-6-1.9v9.4c0 5.3-4.2 9.2-9.2 9.2S13.6 34 13.6 29s4.4-9.3 9.6-8.8v5.3a3.9 3.9 0 1 0 3.8 3.9z" fill="#fff"/></svg>`,
};
const REFRESH_SVG = `<svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>`;

// ---------------- state ----------------
const store = {
  load() {
    try { return JSON.parse(localStorage.getItem('sd1.sources')) || []; } catch { return []; }
  },
  save() { localStorage.setItem('sd1.sources', JSON.stringify(state.sources.map(({ id, platform, channel, videoLink }) => ({ id, platform, channel, videoLink })))); },
};
const state = {
  sources: store.load(),
  results: {}, // id -> latest result
  prev: {}, // id -> previous numbers for deltas
  demo: localStorage.getItem('sd1.demo') === '1',
  checkedOnce: false,
  pollTimer: null,
  lastSync: null,
};
const uid = () => Math.random().toString(36).slice(2, 10);
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => (n === null || n === undefined ? null : Number(n).toLocaleString('en-US'));

function detectPlatform(s) {
  s = String(s || '').toLowerCase();
  if (/youtube\.com|youtu\.be/.test(s)) return 'youtube';
  if (/twitch\.tv/.test(s)) return 'twitch';
  if (/kick\.com/.test(s)) return 'kick';
  if (/tiktok\.com/.test(s)) return 'tiktok';
  return null;
}

function ensureOneRowEach() {
  for (const p of ORDER) {
    if (!state.sources.some((s) => s.platform === p)) state.sources.push({ id: uid(), platform: p, channel: '', videoLink: '' });
  }
}
const filled = () => state.sources.filter((s) => (s.channel || '').trim() || (s.videoLink || '').trim());

// ---------------- API ----------------
async function fetchStats(sources, force = false) {
  const payload = sources.map((s) => ({ id: s.id, platform: s.platform, channel: s.channel, videoLink: s.videoLink, demo: state.demo }));
  const res = await fetch('api/stats', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sources: payload, force }) });
  if (!res.ok) throw new Error('Server error ' + res.status);
  const { results } = await res.json();
  for (const r of results) {
    const old = state.results[r.id];
    if (old) state.prev[r.id] = { viewers: old.viewers, followers: old.followers, likes: old.likes, members: old.members };
    state.results[r.id] = r;
  }
  return results;
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.add('hidden'), 3200);
}

// ================= PAGE 1: SETUP =================
function renderSetup() {
  ensureOneRowEach();
  const grid = $('#platform-grid');
  grid.innerHTML = ORDER.map((p) => {
    const meta = PLATFORMS[p];
    const rows = state.sources.filter((s) => s.platform === p);
    return `<article class="plat-card" data-platform="${p}">
      <div class="plat-head">${LOGOS[p]}<div><h3>${meta.name}</h3><p>Paste the channel link</p></div>
        ${rows.length > 1 ? `<span class="count-tag">${rows.length} channels</span>` : ''}</div>
      ${rows.map((s) => rowHtml(s, rows.length > 1)).join('')}
      <button class="link-btn" data-add="${p}">+ Add another ${meta.name} channel</button>
    </article>`;
  }).join('');
}

function rowHtml(s, removable) {
  const meta = PLATFORMS[s.platform];
  const r = state.results[s.id];
  const showVideo = s.showVideo || (s.videoLink || '').trim() || (r && ['offline', 'needs_video_link'].includes(r.status) && s.platform === 'youtube');
  let status = '';
  if (s.checking) status = `<div class="status-line">Checking…</div>`;
  else if (s.warn) status = `<div class="status-line warn">${esc(s.warn)}</div>`;
  else if (r && filled().includes(s)) {
    if (r.status === 'live') status = `<div class="status-line ok">● Live now${r.viewers != null ? ` · ${fmt(r.viewers)} watching` : ''}${r.channelName ? ` · ${esc(r.channelName)}` : ''}</div>`;
    else if (r.status === 'offline') status = `<div class="status-line warn">${esc(r.channelName ? r.channelName + ': ' : '')}${esc(r.message || 'Not live right now.')}</div>`;
    else if (r.status === 'connecting') status = `<div class="status-line">${esc(r.message)}</div>`;
    else status = `<div class="status-line err">${esc(r.message || 'Could not load this channel.')}</div>`;
  }
  return `<div class="src-row" data-id="${s.id}">
    <div class="field"><input data-k="channel" value="${esc(s.channel)}" placeholder="${meta.hint}" spellcheck="false" />
      ${removable ? `<button class="remove" data-remove="${s.id}" title="Remove">×</button>` : ''}</div>
    ${showVideo ? `<span class="field-label">Live video link (use this if we can't find the live stream from the channel)</span>
      <div class="field video-field"><input data-k="videoLink" value="${esc(s.videoLink)}" placeholder="${meta.videoHint}" spellcheck="false" /></div>`
      : `<button class="link-btn" data-showvideo="${s.id}">Have a live video link instead?</button>`}
    ${status}
  </div>`;
}

function bindSetup() {
  const grid = $('#platform-grid');
  grid.addEventListener('input', (e) => {
    const row = e.target.closest('.src-row');
    if (!row) return;
    const s = state.sources.find((x) => x.id === row.dataset.id);
    s[e.target.dataset.k] = e.target.value;
    s.warn = null;
    const other = detectPlatform(e.target.value);
    if (other && other !== s.platform) s.warn = `This looks like a ${PLATFORMS[other].name} link. Put it in the ${PLATFORMS[other].name} box.`;
    delete state.results[s.id];
    state.checkedOnce = false;
    store.save();
    // Update just the status line without re-rendering (keeps focus).
    const st = row.querySelector('.status-line');
    if (st) st.remove();
    if (s.warn) row.insertAdjacentHTML('beforeend', `<div class="status-line warn">${esc(s.warn)}</div>`);
  });
  grid.addEventListener('click', (e) => {
    const add = e.target.closest('[data-add]');
    const rm = e.target.closest('[data-remove]');
    const sv = e.target.closest('[data-showvideo]');
    if (add) { state.sources.push({ id: uid(), platform: add.dataset.add, channel: '', videoLink: '' }); store.save(); renderSetup(); }
    if (rm) { state.sources = state.sources.filter((s) => s.id !== rm.dataset.remove); store.save(); renderSetup(); }
    if (sv) { const s = state.sources.find((x) => x.id === sv.dataset.showvideo); s.showVideo = true; renderSetup(); $(`[data-id="${s.id}"] [data-k="videoLink"]`)?.focus(); }
  });

  $('#btn-continue').addEventListener('click', onContinue);
  $('#btn-demo').addEventListener('click', () => {
    state.demo = true;
    localStorage.setItem('sd1.demo', '1');
    if (!filled().length) {
      state.sources = ORDER.map((p) => ({ id: uid(), platform: p, channel: `demo-${p}`, videoLink: '' }));
      store.save();
    }
    goDashboard();
  });
}

async function onContinue() {
  const list = filled();
  const msg = $('#setup-msg');
  if (!list.length) { msg.textContent = 'Paste at least one channel link to continue.'; return; }
  if (list.some((s) => s.warn)) { msg.textContent = 'One of the links is in the wrong platform box.'; return; }
  if (state.demo) { state.demo = false; localStorage.removeItem('sd1.demo'); }
  if (state.checkedOnce) return goDashboard();

  const btn = $('#btn-continue');
  btn.disabled = true;
  btn.querySelector('span').textContent = 'Finding your live streams…';
  list.forEach((s) => (s.checking = true));
  renderSetup();
  try {
    await fetchStats(list, true);
  } catch (e) {
    msg.textContent = "Can't reach the app's server. Is it still running?";
  }
  list.forEach((s) => (s.checking = false));
  btn.disabled = false;
  const notLive = list.filter((s) => state.results[s.id]?.status !== 'live');
  if (!notLive.length) return goDashboard();
  state.checkedOnce = true;
  renderSetup();
  btn.querySelector('span').textContent = 'Continue anyway';
  msg.textContent = `${notLive.length === 1 ? "One channel isn't" : `${notLive.length} channels aren't`} live or couldn't be loaded. Paste a live video link where shown, or continue: the dashboard keeps checking and shows the stream as soon as it goes live.`;
}

// ================= PAGE 2: DASHBOARD =================
function goDashboard() {
  $('#page-setup').classList.add('hidden');
  $('#page-dash').classList.remove('hidden');
  window.scrollTo(0, 0);
  renderDash();
  refreshAll(Object.keys(state.results).length === 0);
  startPolling();
}
function goSetup() {
  stopPolling();
  state.checkedOnce = false;
  $('#btn-continue span').textContent = 'Show my live streams';
  $('#setup-msg').textContent = '';
  if (state.demo) { state.sources = state.sources.filter((s) => !s.channel.startsWith('demo-')); state.demo = false; localStorage.removeItem('sd1.demo'); state.results = {}; store.save(); }
  $('#page-dash').classList.add('hidden');
  $('#page-setup').classList.remove('hidden');
  renderSetup();
}

function startPolling() {
  stopPolling();
  if (!$('#auto-refresh').checked) return;
  state.pollTimer = setInterval(() => refreshAll(false, true), POLL_MS);
}
function stopPolling() { clearInterval(state.pollTimer); state.pollTimer = null; }

async function refreshAll(force = true, quiet = false) {
  const list = filled();
  if (!list.length) return;
  const btn = $('#btn-refresh-all');
  if (!quiet) btn.classList.add('spinning');
  try {
    await fetchStats(list, force);
    state.lastSync = Date.now();
    renderDash();
    if (force && !quiet) toast('All streams synced to the latest numbers');
  } catch {
    $('#updated-at').textContent = 'Server not reachable';
  } finally {
    btn.classList.remove('spinning');
  }
}

async function refreshOne(id, btn) {
  const s = state.sources.find((x) => x.id === id);
  btn.classList.add('spinning');
  try {
    await fetchStats([s], true);
    renderDash();
  } catch { toast('Could not refresh. Is the app still running?'); }
  btn.classList.remove('spinning');
}

function renderDash() {
  const list = filled();
  const results = list.map((s) => ({ s, r: state.results[s.id] }));
  // sort: live first, by viewers desc
  results.sort((a, b) => {
    const la = a.r?.status === 'live' ? 1 : 0, lb = b.r?.status === 'live' ? 1 : 0;
    if (la !== lb) return lb - la;
    return (b.r?.viewers || 0) - (a.r?.viewers || 0);
  });

  // ---- summary ----
  const live = results.filter((x) => x.r?.status === 'live');
  const sum = (k, arr = results) => arr.reduce((a, x) => a + (Number(x.r?.[k]) || 0), 0);
  const totalViewers = sum('viewers', live);
  animateNumber($('#total-viewers'), totalViewers);
  $('#total-followers').textContent = fmt(sum('followers'));
  $('#total-likes').textContent = fmt(sum('likes', live));
  $('#live-count').innerHTML = `<i></i>${live.length} of ${list.length} live`;
  const byPlat = {};
  for (const x of live) byPlat[x.s.platform] = (byPlat[x.s.platform] || 0) + (Number(x.r.viewers) || 0);
  $('#split-bar').innerHTML = ORDER.filter((p) => byPlat[p]).map((p) => `<span style="flex-grow:${byPlat[p]};background:${BAR[p]}"></span>`).join('');
  $('#split-legend').innerHTML = ORDER.filter((p) => byPlat[p] !== undefined).map((p) => {
    const pct = totalViewers ? Math.round((byPlat[p] / totalViewers) * 100) : 0;
    return `<span><i style="background:${BAR[p]}"></i>${PLATFORMS[p].name} ${fmt(byPlat[p])} · ${pct}%</span>`;
  }).join('');
  updateSyncLabel();

  // ---- rows ----
  const el = $('#stream-list');
  if (!results.length) { el.innerHTML = `<div class="empty">No channels yet. Click "Edit channels" to add some.</div>`; return; }
  el.innerHTML = results.map(({ s, r }) => streamRow(s, r)).join('');
}

function statBubble(cls, label, value, prev, note) {
  if (value === null || value === undefined) {
    return `<div class="stat ${cls}" title="${esc(note || 'Not available on this platform')}"><div class="bubble na">N/A</div><span class="lbl">${esc(label)}</span></div>`;
  }
  const text = fmt(value);
  const size = text.length <= 4 ? 22 : text.length <= 6 ? 19 : text.length <= 8 ? 16 : text.length <= 10 ? 14 : 12;
  let dir = '', delta = '';
  if (prev !== null && prev !== undefined && prev !== value) {
    const d = value - prev;
    dir = d > 0 ? 'up' : 'down';
    delta = `<span class="delta show ${d < 0 ? 'neg' : ''}">${d > 0 ? '+' : ''}${fmt(d)}</span>`;
  }
  return `<div class="stat ${cls}" ${note ? `title="${esc(note)}"` : ''}>
    <div class="bubble ${dir}" style="font-size:${size}px">${text}${delta}${note ? '<span class="info">i</span>' : ''}</div>
    <span class="lbl">${esc(label)}</span></div>`;
}

function streamRow(s, r) {
  const meta = PLATFORMS[s.platform];
  const prev = state.prev[s.id] || {};
  if (!r) {
    return `<div class="stream-row"><div class="stream-card"><div class="thumb-wrap"><div class="thumb skeleton"></div>
      <div class="plat-badge">${LOGOS[s.platform]}</div></div>
      <div class="stream-body"><div><div class="skeleton" style="height:20px;width:60%"></div><div class="skeleton" style="height:14px;width:30%;margin-top:10px"></div></div></div></div>
      <div class="row-side"><button class="row-refresh" data-refresh="${s.id}" title="Refresh this stream">${REFRESH_SVG}</button></div></div>`;
  }
  const isLive = r.status === 'live';
  const title = isLive ? r.title : r.status === 'offline' ? 'Offline' : r.status === 'connecting' ? 'Connecting…' : r.status === 'needs_key' ? 'API key needed' : 'Could not load';
  const msg = !isLive && r.message ? `<div class="stream-msg ${r.status === 'error' || r.status === 'needs_key' ? 'err' : ''}">${esc(r.message)}</div>` : '';
  const thumb = isLive && r.thumbnail
    ? `<img class="thumb" src="${esc(r.thumbnail)}" alt="" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'thumb placeholder',textContent:'No preview'}))" />`
    : `<div class="thumb placeholder">${isLive ? 'No preview' : r.avatar ? `<img src="${esc(r.avatar)}" style="width:64px;height:64px;border-radius:50%" referrerpolicy="no-referrer" alt="" />` : esc(meta.name)}</div>`;
  const link = r.url && r.url !== '#' ? r.url : r.channelUrl && r.channelUrl !== '#' ? r.channelUrl : null;
  const updated = r.fetchedAt ? new Date(r.fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';

  return `<div class="stream-row" data-id="${s.id}">
    <div class="stream-card ${isLive ? '' : 'offline'}">
      <div class="thumb-wrap">${thumb}
        ${isLive ? `<span class="live-tag">LIVE</span>` : ''}
        ${isLive && r.startedAt ? `<span class="time-tag" data-started="${esc(r.startedAt)}">${elapsed(r.startedAt)}</span>` : ''}
        <div class="plat-badge" title="${meta.name}">${LOGOS[s.platform]}</div>
      </div>
      <div class="stream-body">
        <div>
          <h3 class="stream-title">${link ? `<a href="${esc(link)}" target="_blank" rel="noopener">${esc(title)}</a>` : esc(title)}</h3>
          <div class="stream-channel">${r.avatar && isLive ? `<img src="${esc(r.avatar)}" alt="" referrerpolicy="no-referrer" />` : ''}<span>${esc(r.channelName || s.channel)}</span>${r.category ? `<span class="cat">· ${esc(r.category)}</span>` : ''}</div>
          ${msg}
        </div>
        <div class="stats">
          ${statBubble('viewers', 'Live viewers', isLive ? r.viewers : null, prev.viewers, isLive ? r.viewersNote : 'Not live')}
          ${statBubble('followers', r.followersLabel || 'Followers', r.followers, prev.followers, r.followersNote)}
          ${statBubble('likes', 'Likes', isLive ? r.likes : null, prev.likes, r.likesNote || (!isLive ? 'Not live' : null))}
          ${statBubble('members', r.membersLabel || 'Members', r.members, prev.members, r.membersNote)}
        </div>
      </div>
    </div>
    <div class="row-side">
      <button class="row-refresh" data-refresh="${s.id}" title="Sync this stream now">${REFRESH_SVG}</button>
      <div class="row-updated">${updated}</div>
    </div>
  </div>`;
}

function elapsed(iso) {
  const ms = Date.now() - new Date(iso).getTime();
  if (!(ms > 0)) return '';
  const t = Math.floor(ms / 1000), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

function updateSyncLabel() {
  if (!state.lastSync) return;
  const s = Math.round((Date.now() - state.lastSync) / 1000);
  $('#updated-at').textContent = s < 3 ? 'Synced just now' : `Synced ${s}s ago`;
}

function animateNumber(el, to) {
  const from = Number(el.dataset.v || 0);
  el.dataset.v = to;
  if (from === to) { el.textContent = fmt(to); return; }
  const t0 = performance.now(), dur = 700;
  const step = (t) => {
    const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmt(Math.round(from + (to - from) * e));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function bindDash() {
  $('#btn-refresh-all').addEventListener('click', () => refreshAll(true));
  $('#btn-edit').addEventListener('click', goSetup);
  $('#stream-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-refresh]');
    if (b) refreshOne(b.dataset.refresh, b);
  });
  $('#auto-refresh').addEventListener('change', startPolling);
  $('#auto-interval').textContent = POLL_MS / 1000;
  setInterval(() => {
    document.querySelectorAll('[data-started]').forEach((el) => (el.textContent = elapsed(el.dataset.started)));
    updateSyncLabel();
  }, 1000);
}

// ================= SETTINGS =================
async function openSettings() {
  $('#settings').classList.remove('hidden');
  $('#settings-msg').textContent = '';
  try {
    const { has } = await (await fetch('api/config')).json();
    for (const [k, v] of Object.entries(has)) {
      const input = $(`#settings-form [name="${k}"]`);
      if (!input) continue;
      input.value = '';
      input.placeholder = v ? '✓ Saved (type to replace)' : '';
      input.classList.toggle('saved', v);
    }
  } catch { /* ignore */ }
}
function bindSettings() {
  document.querySelectorAll('[data-open-settings]').forEach((b) => b.addEventListener('click', openSettings));
  document.querySelectorAll('[data-close-settings]').forEach((b) => b.addEventListener('click', () => $('#settings').classList.add('hidden')));
  $('#settings').addEventListener('click', (e) => { if (e.target.id === 'settings') $('#settings').classList.add('hidden'); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#settings').classList.add('hidden'); });
  $('#settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = {};
    for (const input of e.target.querySelectorAll('input')) if (input.value.trim()) data[input.name] = input.value.trim();
    if (!Object.keys(data).length) { $('#settings-msg').textContent = 'Nothing new to save.'; return; }
    await fetch('api/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    $('#settings-msg').textContent = 'Saved on this computer.';
    await openSettings();
    $('#settings-msg').textContent = 'Saved on this computer.';
    state.results = {};
    state.checkedOnce = false;
    if (!$('#page-dash').classList.contains('hidden')) refreshAll(true);
    else renderSetup();
  });
}

// ================= boot =================
bindSetup();
bindDash();
bindSettings();
renderSetup();
if (new URLSearchParams(location.search).has('demo')) $('#btn-demo').click();
else if (state.demo && filled().length) goDashboard();
