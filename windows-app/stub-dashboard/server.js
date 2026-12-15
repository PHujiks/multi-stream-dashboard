import http from 'http'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const dir = path.dirname(fileURLToPath(import.meta.url));
export async function start({ port = 0, dataDir } = {}) {
  const srv = http.createServer((req, res) => { res.setHeader('Content-Type', 'text/html'); res.end(fs.readFileSync(path.join(dir, 'public', 'index.html'))); });
  await new Promise((r, j) => { srv.once('error', j); srv.listen(port, '127.0.0.1', r); });
  const p = srv.address().port; return { port: p, url: `http://127.0.0.1:${p}/`, close: () => srv.close() };
}
