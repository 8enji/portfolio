import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, sep, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleNodeDynamic, writeResponse } from './node-adapter.js';

const publicDir = fileURLToPath(new URL('../../dist/public/', import.meta.url));
const types: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2' };
const server = createServer(async (request, response) => {
  try {
    if (await handleNodeDynamic(request, response)) return;
    if (!['GET', 'HEAD'].includes(request.method ?? 'GET')) {
      response.writeHead(405, { Allow: 'GET, HEAD', 'Cache-Control': 'no-store' }); response.end(); return;
    }
    const url = new URL(request.url ?? '/', 'http://localhost');
    const pathname = decodeURIComponent(url.pathname);
    if (/^\/(?:about\/|work\/|socials\/)?index\.html$/.test(pathname)) {
      response.writeHead(308, { Location: pathname.slice(0, -'index.html'.length) + url.search });
      response.end(); return;
    }
    if (pathname.includes('\\') || pathname.includes('\0')) throw new Error('Invalid static path');
    let file = resolve(publicDir, '.' + pathname);
    if (file !== resolve(publicDir) && !file.startsWith(resolve(publicDir) + sep)) throw new Error('Invalid static path');
    try {
      if ((await stat(file)).isDirectory()) {
        if (!pathname.endsWith('/')) {
          response.writeHead(308, { Location: url.pathname + '/' + url.search, 'Cache-Control': 'no-store' }); response.end(); return;
        }
        file = resolve(file, 'index.html');
      }
      const data = await readFile(file);
      const immutable = /^\/assets\/[\w-]+\.[a-f0-9]{16}\.[a-z0-9]+$/.test(pathname);
      response.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff', 'Cache-Control': immutable
          ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate' });
      response.end(request.method === 'HEAD' ? undefined : data);
    } catch {
      await writeResponse(new Response(await readFile(resolve(publicDir, '404.html'), 'utf8'), { status: 404,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }), response, request.method === 'HEAD');
    }
  } catch {
    response.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(request.method === 'HEAD' ? undefined : 'Content temporarily unavailable');
  }
});
const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid PORT');
server.listen(port, process.env.HOST ?? '127.0.0.1', () => console.log('Portfolio server is ready'));
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => server.close(() => process.exit(0)));
