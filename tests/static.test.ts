import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer, request as httpRequest } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { resolve, relative } from 'node:path';
import vm from 'node:vm';
import { renderShell, type Site } from '../src/server/shell.js';
import { renderMarkdown } from '../src/server/markdown.js';

const publicDir = resolve('dist/public');
const keys = ['home', 'about', 'work', 'blog', 'socials'];
let server: ChildProcess;
let origin: string;

async function files(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const result: string[] = [];
  for (const entry of entries) {
    assert.equal(entry.isSymbolicLink(), false, 'public output cannot link outside its allowlist');
    const file = resolve(directory, entry.name);
    if (entry.isDirectory()) result.push(...await files(file));
    else result.push(relative(publicDir, file).replaceAll('\\', '/'));
  }
  return result;
}

function request(path: string, method = 'GET') {
  return new Promise<{ status: number; headers: import('node:http').IncomingHttpHeaders; body: string }>((resolveRequest, reject) => {
    const req = httpRequest(new URL(path, origin), { method }, response => {
      const body: Buffer[] = [];
      response.on('data', chunk => body.push(Buffer.from(chunk)));
      response.on('end', () => resolveRequest({ status: response.statusCode!, headers: response.headers, body: Buffer.concat(body).toString('utf8') }));
    });
    req.on('error', reject);
    req.setTimeout(5000, () => req.destroy(new Error('Test HTTP request timed out')));
    req.end();
  });
}

before(async () => {
  const socket = createServer();
  await new Promise<void>(done => socket.listen(0, '127.0.0.1', done));
  const address = socket.address();
  assert.ok(address && typeof address === 'object');
  const port = address.port;
  await new Promise<void>((done, reject) => socket.close(error => error ? reject(error) : done()));
  origin = `http://127.0.0.1:${port}`;
  const env: NodeJS.ProcessEnv = { ...process.env, HOST: '127.0.0.1', PORT: String(port) };
  for (const key of ['DATABASE_URL', 'DATABASE_URL_UNPOOLED', 'TEST_DATABASE_URL', 'TEST_DATABASE_URL_POOLED']) delete env[key];
  server = spawn(process.execPath, ['dist/server/server.mjs'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  // Never surface raw child errors: deployment configuration can contain secrets.
  server.stdout?.resume(); server.stderr?.resume();
  for (let attempt = 0; attempt < 100; attempt++) {
    assert.equal(server.exitCode, null, 'NAS bundle exited before becoming ready');
    try { if ((await request('/')).status === 200) return; } catch { /* Starting. */ }
    await new Promise(done => setTimeout(done, 50));
  }
  throw new Error('NAS bundle did not become ready');
});

after(async () => {
  if (!server || server.exitCode !== null) return;
  const closed = new Promise<void>(done => server.once('exit', () => done()));
  server.kill('SIGTERM');
  await Promise.race([closed, new Promise(done => setTimeout(done, 1000))]);
  if (server.exitCode === null) server.kill('SIGKILL');
});

test('static output contains only public assets/core pages and strips every legacy post', async () => {
  const output = await files(publicDir);
  const core = ['index.html', 'about/index.html', 'work/index.html', 'socials/index.html', '404.html'];
  for (const file of core) assert.ok(output.includes(file), `Missing static core page ${file}`);
  const allowed = new Set([...core, 'apple-touch-icon.png', 'crackle-mask.png', 'favicon.ico', 'favicon.svg',
    'grain-dark.png', 'grain-light.png', 'letterpress-mask.png', 'social-preview.png', 'social-preview.svg',
    'content.js', 'pages.js', 'robots.txt']);
  for (const file of output) assert.ok(allowed.has(file) || /^fonts\/[^/]+\.(?:otf|ttf|woff2?)$/.test(file), `Unexpected public output ${file}`);
  assert.equal(output.some(file => /^(?:api|src|scripts|tests|templates|db|server|post|blog|garden|reviews)\//.test(file)), false);
  assert.equal(output.some(file => /(?:^|\/)(?:\.env[^/]*|runtime\.json|package(?:-lock)?\.json|sitemap\.xml)$/.test(file)), false);
  const context = vm.createContext({});
  context.window = context;
  const publicContent = await readFile(resolve(publicDir, 'content.js'), 'utf8');
  vm.runInContext(publicContent, context);
  assert.deepEqual(Object.keys(context.SITE.posts), []);
  assert.equal(context.SITE.blog.items.length, 0);
  const source = vm.createContext({}); source.window = source;
  vm.runInContext(await readFile('content.js', 'utf8'), source);
  for (const [slug, post] of Object.entries(source.SITE.posts) as [string, { title: string; dek: string }][]) {
    assert.equal(publicContent.includes(slug), false, 'legacy slug must not be shipped as browser content');
    assert.equal(publicContent.includes(post.title), false, 'draft title must not be shipped as browser content');
    assert.equal(publicContent.includes(post.dek), false, 'draft summary must not be shipped as browser content');
  }
});

test('static metadata, primary navigation, and five-section mobile teaser remain intact', async () => {
  for (const file of ['index.html', 'about/index.html', 'work/index.html', 'socials/index.html']) {
    const html = await readFile(resolve(publicDir, file), 'utf8');
    assert.match(html, /<title>[^<]+<\/title>/);
    assert.match(html, /<link rel="canonical" href="https:\/\/www\.bencharest\.com\//);
    assert.match(html, /<meta name="description" content="[^"]+"/);
    const nav = /<nav id="primary-nav"[\s\S]*?<\/nav>/.exec(html)?.[0];
    assert.ok(nav);
    assert.deepEqual([...nav.matchAll(/data-route="([^"]+)"/g)].map(match => match[1]), keys);
    const structured = /<script type="application\/ld\+json" id="structured-data">([\s\S]*?)<\/script>/.exec(html);
    assert.ok(structured); assert.equal(JSON.parse(structured[1])['@context'], 'https://schema.org');
  }
  const context = vm.createContext({}); context.window = context;
  vm.runInContext(await readFile(resolve(publicDir, 'content.js'), 'utf8'), context);
  vm.runInContext(await readFile(resolve(publicDir, 'pages.js'), 'utf8'), context);
  assert.deepEqual(Array.from(context.Portfolio.keys), keys);
  const teaser = context.Portfolio.render('blog');
  for (const path of ['/blog/', '/garden/', '/reviews/music/']) assert.ok(teaser.includes(`href="${path}"`));
  for (const path of ['/blog/', '/blog/example/', '/post/example/', '/garden/example/', '/reviews/music/example/']) assert.equal(context.Portfolio.isLivePath(path), true);
  assert.equal(context.Portfolio.isLivePath('/about/'), false);
  const template = await readFile('templates/index.html', 'utf8');
  assert.match(template, /const STACK_KEYS = Portfolio\.keys/);
  const router = [...template.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(match => match[1]).find(script => script.includes('const STACK_KEYS'));
  assert.ok(router);
  let checks = 0;
  vm.runInNewContext(router, { document: { body: { hasAttribute: (name: string) => { assert.equal(name, 'data-server-rendered'); checks++; return true; } } } });
  assert.equal(checks, 1, 'SSR content exits before any client router repaint or listeners');
});

test('NAS server serves core/assets/404 without database and fails dynamic content closed', async () => {
  for (const path of ['/', '/about/', '/work/', '/socials/']) assert.equal((await request(path)).status, 200);
  const asset = await request('/content.js'); assert.equal(asset.status, 200); assert.match(String(asset.headers['content-type']), /javascript/);
  for (const path of ['/missing-page', '/src/server/server.ts', '/dist/runtime.json', '/.env.local', '/db/migrations/001_garden.sql', '/post/letting-agents-write-code/index.html']) {
    const response = await request(path);
    assert.equal(response.status, 404, path);
    assert.equal(response.body.includes('DATABASE_URL'), false);
  }
  for (const path of ['/api/content/entries', '/api/garden/notes', '/blog/', '/garden/', '/reviews/music/', '/sitemap.xml']) {
    const response = await request(path);
    assert.equal(response.status, 503, path); assert.equal(response.headers['cache-control'], 'no-store');
    assert.doesNotMatch(response.body, /DATABASE_URL|postgres(?:ql)?:\/\/|password|stack trace|node_modules/i);
  }
  assert.equal((await request('/')).status, 200, 'content failure must not take down the static homepage');
});

test('NAS HEAD omits bodies and unsupported static/dynamic methods return 405', async () => {
  const home = await request('/', 'HEAD'); assert.equal(home.status, 200); assert.equal(home.body, '');
  const api = await request('/api/content/entries', 'HEAD'); assert.equal(api.status, 503); assert.equal(api.body, '');
  for (const method of ['POST', 'TRACE']) {
    for (const path of ['/', '/api/content/entries', '/garden/']) {
      const response = await request(path, method);
      assert.equal(response.status, 405, `${method} ${path}`); assert.equal(response.headers.allow, 'GET, HEAD');
    }
  }
});

test('metadata and JSON-LD escape hostile text; Markdown retains formatting while dropping executable content', async () => {
  const hostile = '</script><script>alert("metadata")</script><img src=x onerror=alert(1)>';
  const site: Site = { url: 'https://www.bencharest.com', name: 'Ben Charest', titles: {}, descriptions: {}, socials: { items: [] } };
  const html = renderShell('<!-- SEO_HEAD --><!-- PAGE_KEY --><!-- PRIMARY_NAV --><!-- PAGE_HTML -->', site,
    { key: 'post', title: hostile, description: hostile, pathname: '/post/example/', body: '<main>Safe body</main>', article: { title: hostile, publishedAt: new Date(0), updatedAt: new Date(1) } });
  assert.doesNotMatch(html, /<script>alert|<img src=x/);
  const json = /id="structured-data">([\s\S]*?)<\/script>/.exec(html)?.[1];
  assert.ok(json); assert.equal(json.includes('<'), false);
  assert.equal(JSON.parse(json)['@graph'].find((entry: { '@type': string }) => entry['@type'] === 'BlogPosting').headline, hostile);
  const markdown = await renderMarkdown('**Safe** ~~old~~ [safe](https://example.com)\n\n<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n[bad](javascript:alert(1))\n\n![bad](data:text/html;base64,PHNjcmlwdD4=)\n\n| A | B |\n| - | - |\n| 1 | 2 |\n\n```js\nconsole.log("safe")\n```');
  assert.match(markdown, /<strong>Safe<\/strong>/); assert.match(markdown, /<del>old<\/del>/);
  assert.match(markdown, /href="https:\/\/example.com"/); assert.match(markdown, /role="region"/); assert.match(markdown, /<pre tabindex="0">/);
  assert.doesNotMatch(markdown, /<(?:script|iframe|svg)\b|onerror\s*=|(?:href|src)="(?:javascript|data):/i);
});
