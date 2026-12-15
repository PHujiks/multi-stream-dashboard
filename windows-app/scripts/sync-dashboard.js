// Copies the dashboard app (server + UI) into ./dashboard and installs its
// production dependencies, so electron-builder bundles it into the installer.
// Source: DASHBOARD_DIR env, else /mnt/project-files/dashboard, else ./stub-dashboard.
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const candidates = [process.env.DASHBOARD_DIR, path.join(__dirname, '..', '..', 'dashboard'), '/mnt/project-files/dashboard', path.join(__dirname, '..', 'stub-dashboard')].filter(Boolean);
const src = candidates.find(p => fs.existsSync(path.join(p, 'package.json')));
if (!src) { console.error('No dashboard source found'); process.exit(1); }
const dest = path.join(__dirname, '..', 'dashboard');
fs.rmSync(dest, { recursive: true, force: true });
fs.cpSync(src, dest, { recursive: true, filter: s => !/[\\/](node_modules|\.git|data)([\\/]|$)/.test(path.relative(src, s) ? '/' + path.relative(src, s) : '') });
console.log('Dashboard copied from', src);
execSync('npm install --omit=dev --no-audit --no-fund', { cwd: dest, stdio: 'inherit' });
