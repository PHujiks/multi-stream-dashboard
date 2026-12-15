// Multi-Stream Dashboard: local server.
// Serves the UI and fetches live stats from YouTube, Twitch, Kick and TikTok.
// Keys are stored only on this computer, in config.json next to this file.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { exec } from 'node:child_process';
import { getYouTube, clearYouTube } from './lib/youtube.js';
import { getTwitch, clearTwitch } from './lib/twitch.js';
import { getKick, clearKick } from './lib/kick.js';
import { getTikTok, clearTikTok } from './lib/tiktok.js';
import { demoStats } from './lib/demo.js';
import { detectPlatform } from './lib/util.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(DIR, 'public');
const HOST = '127.0.0.1'; // only reachable from this computer
let CONFIG_FILE = path.join(process.env.DATA_DIR || DIR, 'config.json');

const KEY_FIELDS = ['youtubeApiKey', 'twitchClientId', 'twitchClientSecret', 'kickClientId', 'kickClientSecret', 'tiktokSignApiKey'];

function loadConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')); } catch { return {}; }
}
function saveConfig(cfg) {
  fs.mkdirSync(path.dirname(CONFIG_FILE), { recursive: true });
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), { mode: 0o600 });
}
let config = {};

const ADAPTERS = { youtube: getYouTube, twitch: getTwitch, kick: getKick, tiktok: getTikTok };

async function statsFor(source, force) {
  const platform = source.platform || detectPlatform(source.channel || source.videoLink);
  const base = { id: source.id, platform, fetchedAt: new Date().toISOString() };
  if (!ADAPTERS[platform]) return { ...base, status: 'error', message: 'Unknown platform.' };
  if (source.demo) return { ...base, ...demoStats({ ...source, platform }) };
  try {
    return { ...base, ...(await ADAPTERS[platform]({ ...source, platform }, config, force)) };
  } catch (e) {
    let message = e?.message || String(e);
    if (/fetch failed|abort|ENOTFOUND|ECONN/i.test(message)) message = `Couldn't reach ${platform} right now. Check the internet connection; it will retry automatically.`;
    if (e?.status === 403 && platform === 'youtube') message = 'YouTube refused the request. Check the API key, or the daily quota may be used up. ' + message;
    if (e?.status === 401 || e?.status === 400 && /client|secret|token/i.test(message)) message = `The ${platform} keys were rejected. Check them in Settings. (${message})`;
    return { ...base, status: 'error', message };
  }
}

function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 1e6) req.destroy(); });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    // Block other websites from calling this local server.
    const origin = req.headers.origin;
    if (origin && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) return send(res, 403, { error: 'Forbidden' });

    if (url.pathname === '/api/config' && req.method === 'GET') {
      const has = Object.fromEntries(KEY_FIELDS.map((k) => [k, !!config[k]]));
      return send(res, 200, { has });
    }
    if (url.pathname === '/api/config' && req.method === 'POST') {
      const body = await readBody(req);
      for (const k of KEY_FIELDS) {
        if (typeof body[k] === 'string') {
          const v = body[k].trim();
          if (v) config[k] = v; else delete config[k];
        }
      }
      saveConfig(config);
      clearYouTube(); clearTwitch(); clearKick(); await clearTikTok();
      return send(res, 200, { ok: true });
    }
    if (url.pathname === '/api/stats' && req.method === 'POST') {
      const body = await readBody(req);
      const sources = Array.isArray(body.sources) ? body.sources.slice(0, 20) : [];
      const force = !!body.force;
      const results = await Promise.all(sources.map((s) => statsFor(s, force)));
      return send(res, 200, { results });
    }

    // Static files
    let p = url.pathname === '/' ? '/index.html' : url.pathname;
    const file = path.normalize(path.join(PUBLIC, p));
    if (!file.startsWith(PUBLIC)) return send(res, 403, 'Forbidden', 'text/plain');
    fs.readFile(file, (err, data) => {
      if (err) return send(res, 404, 'Not found', 'text/plain');
      send(res, 200, data, MIME[path.extname(file)] || 'application/octet-stream');
    });
  } catch (e) {
    send(res, 500, { error: e?.message || String(e) });
  }
});

/**
 * Start the server. Used by the Windows (Electron) wrapper and by `npm start`.
 * port 0 picks a free port. dataDir is where config.json (API keys) is kept.
 */
export async function start({ port = 0, dataDir } = {}) {
  if (dataDir) CONFIG_FILE = path.join(dataDir, 'config.json');
  config = loadConfig();
  // Safe to call again after a failed attempt (e.g. EADDRINUSE): try the next port.
  await new Promise((resolve, reject) => {
    const onError = (err) => { server.off('listening', onListening); reject(err); };
    const onListening = () => { server.off('error', onError); resolve(); };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, HOST);
  });
  const actualPort = server.address().port;
  return {
    port: actualPort,
    url: `http://127.0.0.1:${actualPort}`,
    close: async () => { await clearTikTok(); await new Promise((r) => server.close(() => r())); },
  };
}

// Run directly: `node server.js`
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { url } = await start({ port: Number(process.env.PORT) || 5177 });
  console.log(`\n  Multi-Stream Dashboard is running at ${url}\n  Keep this window open while you stream. Press Ctrl+C to stop.\n`);
  if (!process.env.NO_OPEN) {
    const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
    exec(cmd, () => {});
  }
}
