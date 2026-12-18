import http from 'node:http';
import { readFileSync } from 'node:fs';
// Runs Lurk on this computer only: node serve.mjs, then open http://localhost:4173
process.chdir(import.meta.dirname);
const type = { html: 'text/html', mjs: 'text/javascript', wasm: 'application/wasm' };
http.createServer((q, r) => {
  const p = new URL(q.url, 'http://x').pathname.slice(1) || 'index.html';
  if (!/^(index\.html|(depth|test)\/[\w.-]+)$/.test(p)) { r.writeHead(404); return r.end(); }
  try { const b = readFileSync(p); r.writeHead(200, { 'content-type': type[p.split('.').pop()] || 'application/octet-stream', 'content-length': b.length }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(4173, '127.0.0.1');
