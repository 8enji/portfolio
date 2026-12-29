import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer, request as httpRequest, type Server } from 'node:http';
import handler from '../api/router.js';
import { publicRequestUrl } from '../src/server/node-adapter.js';

let server: Server;
let origin: string;
let originalDatabaseUrl: string | undefined;

function request(path: string, method = 'GET') {
  return new Promise<{ status: number; headers: import('node:http').IncomingHttpHeaders; body: string }>((done, reject) => {
    const req = httpRequest(new URL(path, origin), { method }, response => {
      const body: Buffer[] = [];
      response.on('data', chunk => body.push(Buffer.from(chunk)));
      response.on('end', () => done({ status: response.statusCode!, headers: response.headers, body: Buffer.concat(body).toString('utf8') }));
    });
    req.on('error', reject); req.setTimeout(5000, () => req.destroy(new Error('Adapter request timed out'))); req.end();
  });
}

before(async () => {
  originalDatabaseUrl = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  server = createServer((incoming, outgoing) => { void handler(incoming, outgoing); });
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  const address = server.address(); assert.ok(address && typeof address === 'object');
  origin = `http://127.0.0.1:${address.port}`;
});
after(async () => {
  if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = originalDatabaseUrl;
  await new Promise<void>((done, reject) => server.close(error => error ? reject(error) : done()));
});

test('rewrite reconstruction preserves public filters and removes only its internal pathname', () => {
  const url = publicRequestUrl('/api/router?__path=%2Fapi%2Fcontent%2Fentries&kind=music_review&q=slow%20songs&tag=ambient&limit=4&offset=8', true);
  assert.equal(url.pathname, '/api/content/entries');
  assert.equal(url.searchParams.has('__path'), false);
  assert.deepEqual(Object.fromEntries(url.searchParams), { kind: 'music_review', q: 'slow songs', tag: 'ambient', limit: '4', offset: '8' });
  assert.equal(publicRequestUrl('/api/content/entries?q=notes').pathname, '/api/content/entries');
  assert.equal(publicRequestUrl('/api/content/entries?q=notes').searchParams.get('q'), 'notes');
});

test('rewrites reject duplicates, protocol-relative/absolute paths, query shadowing, and unsupported destinations', () => {
  for (const path of ['', '?q=only', '?__path=/garden/&__path=/blog/', '?__path=https://evil.example/blog/',
    '?__path=//evil.example/blog/', '?__path=blog/', '?__path=/about/', '?__path=/api/router',
    '?__path=/api/%2e%2e/about/', '?__path=/api/content/entries%3Fq%3Dshadow', '?__path=/api/content/%23fragment', '?__path=/api/content/%5Cbad', '?__path=/api/content/%00bad']) {
    assert.throws(() => publicRequestUrl('/api/router' + path, true), /Invalid public route/, path);
  }
});

test('actual Vercel handler returns safe 503 for rewritten DB-backed requests and keeps HEAD empty', async () => {
  for (const path of ['/api/content/entries', '/api/garden/notes', '/blog/', '/post/example/', '/sitemap.xml']) {
    const rewritten = '/api/router?__path=' + encodeURIComponent(path);
    const response = await request(rewritten);
    assert.equal(response.status, 503, path); assert.equal(response.headers['cache-control'], 'no-store');
    assert.doesNotMatch(response.body, /DATABASE_URL|postgres(?:ql)?:\/\/|password|stack trace|node_modules/i);
    const head = await request(rewritten, 'HEAD'); assert.equal(head.status, 503); assert.equal(head.body, '');
  }
});

test('actual Vercel handler rejects malformed rewrites and returns 405 before constructing unsupported Web Requests', async () => {
  for (const path of ['/api/router', '/api/router?__path=/garden/&__path=/blog/', '/api/router?__path=//evil.example/blog/', '/api/router?__path=/about/', '/api/router?__path=/garden/']) {
    const response = await request(path); assert.equal(response.status, 400); assert.equal(response.headers['cache-control'], 'no-store');
    assert.deepEqual(JSON.parse(response.body), { error: 'Invalid content request' });
  }
  for (const method of ['POST', 'TRACE']) {
    const response = await request('/api/router?__path=%2Fapi%2Fcontent%2Fentries', method);
    assert.equal(response.status, 405); assert.equal(response.headers.allow, 'GET, HEAD');
  }
});

test('API validation and unknown-route responses work before database initialization', async () => {
  const cases = [
    { path: '/api/garden/notes/INVALID', query: '', status: 400 },
    { path: '/api/content/entries/garden_note/INVALID', query: '', status: 400 },
    { path: '/api/content/entries/unknown-kind/valid-slug', query: '', status: 400 },
    { path: '/api/content/entries', query: '&limit=0', status: 400 },
    { path: '/api/content/entries', query: '&kind=blog_post&maturity=evergreen', status: 400 },
    { path: '/api/content/tags', query: '&kind=unknown-kind', status: 400 },
    { path: '/api/content/unknown', query: '', status: 404 },
    { path: '/api/garden/unknown', query: '', status: 404 }
  ];
  for (const { path, query, status } of cases) {
    const response = await request('/api/router?__path=' + encodeURIComponent(path) + query);
    assert.equal(response.status, status, path + query);
    assert.equal(response.headers['cache-control'], 'no-store');
    assert.deepEqual(JSON.parse(response.body), { error: status === 400 ? 'Invalid content request' : 'Content not found' });
  }
});

test('Vercel forwards navigation requests and returns a compact, private failure page', async () => {
  const result = await fetch(origin + '/api/router?__path=%2Fblog%2F', {
    headers: { Accept: 'application/vnd.bencharest.page+json' },
  });
  assert.equal(result.status, 503);
  assert.equal(result.headers.get('vary'), 'Accept');
  assert.equal(result.headers.get('cache-control'), 'no-store');
  const body = await result.json();
  assert.equal(body.key, 'notfound');
  assert.match(body.main, /Try again/);
  assert.doesNotMatch(JSON.stringify(body), /DATABASE_URL|postgres(?:ql)?:\/\/|password|stack trace|node_modules/i);
});

test('only canonical published blog views opt into the shared CDN tag', async () => {
  const { cacheBlogView } = await import('../src/server/blog-cdn.js');
  function view(path: string, status = 200, headers: Record<string, string> = {}) {
    const response = new Response(null, { status, headers: { 'Cache-Control': 'no-store', Vary: 'Accept', ...headers } });
    cacheBlogView(new URL(path, origin), response);
    return response.headers;
  }
  function cached(headers: Headers) {
    assert.equal(headers.get('vary'), 'Accept');
    assert.equal(headers.get('cache-control'), 'public, max-age=0, must-revalidate');
    assert.equal(headers.get('vercel-cdn-cache-control'), 'max-age=3600, must-revalidate');
    assert.equal(headers.get('vercel-cache-tag'), 'portfolio-published-blog');
  }
  for (const path of ['/blog/', '/blog/?page=2', '/post/sample/']) {
    for (const type of ['text/html', 'application/json']) cached(view(path, 200, { 'Content-Type': type }));
  }
  const diagram = '/post/sample/figures/task-lifecycle';
  const svg = { 'Content-Type': 'image/svg+xml' };
  cached(view(diagram + '.svg', 200, svg));
  cached(view(diagram + '-mobile.svg', 200, svg));
  const photo = '/post/sample/figures/gdmbr-4187-4x3.webp';
  cached(view(photo, 200, { 'Content-Type': 'image/webp' }));
  const { responsivePhoto } = await import('../src/lib/content/photo-assets.js');
  const versioned = '/post/sample/' + responsivePhoto('figures/gdmbr-4187-4x3.webp', 1)!.src;
  const avif = '/post/sample/' + responsivePhoto('figures/gdmbr-4187-4x3.webp', 1)!.avif.split(' ')[0];
  assert.equal(view(avif, 200, { 'Content-Type': 'image/avif' }).get('cache-control'), 'public, max-age=3600, immutable');
  const imageHeaders = view(versioned, 200, { 'Content-Type': 'image/webp' });
  assert.equal(imageHeaders.get('cache-control'), 'public, max-age=3600, immutable');
  assert.equal(imageHeaders.get('vercel-cache-tag'), 'portfolio-published-blog');
  for (const headers of [
    view(avif, 200, { 'Content-Type': 'image/webp' }),
    view(versioned.replace(/\.[a-f0-9]{16}\./, '.0000000000000000.'), 200, { 'Content-Type': 'image/webp' }),
    view('/post/sample/figures/ride-4x3.webp', 200, { 'Content-Type': 'image/webp' }),
    view(photo, 200, { 'Content-Type': 'text/html' }), view(photo, 404, { 'Content-Type': 'image/webp' }),
    view(diagram + '.svg?preview=1', 200, svg), view('/post/sample/figures/private.svg', 200, svg),
    ...[308, 404, 503].map(status => view(diagram + '.svg', status, svg)),
    view(diagram + '.svg', 200, { 'Content-Type': 'text/html' }),
    ...['/api/content/entries', '/sitemap.xml', '/post/sample/figures/context-architecture.svg',
      '/blog/?refresh=1', '/blog/?page=1&page=2', '/post/sample/?preview=yes'].map(path => view(path)),
    ...[308, 404, 503].map(status => view('/blog/', status)),
    view('/blog/', 200, { 'Set-Cookie': 'session=private' }), view('/blog/', 200, { Vary: 'Cookie' }),
  ]) {
    assert.equal(headers.get('cache-control'), 'no-store');
    assert.equal(headers.has('vercel-cache-tag'), false);
    assert.equal(headers.has('vercel-cdn-cache-control'), false);
  }
});
