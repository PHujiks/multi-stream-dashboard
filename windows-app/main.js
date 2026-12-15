// Electron shell: starts the dashboard's local Node server inside the app
// and shows it in a desktop window. No browser or terminal needed.
const { app, BrowserWindow, shell, Menu, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

const DATA_DIR = app.getPath('userData');            // %APPDATA%\Multi-Stream Dashboard
const STATE_FILE = path.join(DATA_DIR, 'window-state.json');
let win, server;

function loadState() {
  try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch { return { width: 1440, height: 900 }; }
}
function saveState() {
  if (!win) return;
  try { fs.writeFileSync(STATE_FILE, JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() })); } catch {}
}

// Fixed preferred port: saved channel links live in the page's localStorage,
// which is tied to the origin (host+port), so the port must stay the same between launches.
const PREFERRED_PORTS = [47321, 47322, 47323, 47324, 47325];

async function startDashboard() {
  process.env.DATA_DIR = process.env.DATA_DIR || DATA_DIR;
  const root = path.join(__dirname, 'dashboard');
  const entryCandidates = ['server.js', 'index.js', 'src/server.js', 'server/index.js'];
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    if (pkg.main) entryCandidates.unshift(pkg.main);
  } catch {}
  const entry = entryCandidates.map(c => path.join(root, c)).find(p => fs.existsSync(p));
  if (!entry) throw new Error('Dashboard server not found in ' + root);
  const mod = await import(pathToFileURL(entry).href);   // works for ESM and CommonJS
  const start = mod.start || (mod.default && mod.default.start);
  if (typeof start !== 'function') throw new Error('Dashboard server does not export start()');
  let lastErr;
  for (const port of [...PREFERRED_PORTS, 0]) {
    try {
      const s = await start({ port, host: '127.0.0.1', dataDir: process.env.DATA_DIR });
      return { ...s, url: s.url || `http://127.0.0.1:${s.port}/` };
    } catch (e) { lastErr = e; if (e && e.code !== 'EADDRINUSE') throw e; }
  }
  throw lastErr;
}

function createWindow(url) {
  const s = loadState();
  win = new BrowserWindow({
    x: s.x, y: s.y, width: s.width || 1440, height: s.height || 900,
    minWidth: 1100, minHeight: 700,
    backgroundColor: '#0d0d12',
    title: 'Multi-Stream Dashboard',
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true }
  });
  if (s.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  // Links to Twitch/YouTube/Kick/TikTok open in the default browser, not inside the app.
  win.webContents.setWindowOpenHandler(({ url: u }) => { if (/^https?:/.test(u)) shell.openExternal(u); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, u) => { if (!u.startsWith(new URL(url).origin)) { e.preventDefault(); shell.openExternal(u); } });
  win.on('close', saveState);
  win.on('closed', () => { win = null; });
  win.loadURL(url);
  // Self-test hook used during builds: MSD_SMOKE_SHOT=<file.png> saves a screenshot and quits.
  if (process.env.MSD_SMOKE_SHOT) win.webContents.once('did-finish-load', () => setTimeout(async () => {
    fs.writeFileSync(process.env.MSD_SMOKE_SHOT, (await win.webContents.capturePage()).toPNG()); app.quit();
  }, 3000));
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(async () => {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'App', submenu: [
      { label: 'Reload', accelerator: 'F5', click: () => win && win.webContents.reload() },
      { label: 'Open data folder', click: () => shell.openPath(DATA_DIR) },
      { type: 'separator' }, { role: 'togglefullscreen' }, { role: 'quit' } ] },
    { label: 'View', submenu: [{ role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }, { role: 'toggleDevTools' }] }
  ]));
  try {
    server = await startDashboard();
    createWindow(server.url);
  } catch (err) {
    dialog.showErrorBox('Multi-Stream Dashboard could not start', String(err && err.stack || err));
    app.quit();
  }
});

app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => { try { server && server.close && server.close(); } catch {} });
