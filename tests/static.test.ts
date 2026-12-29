import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer, request as httpRequest } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { resolve, relative } from 'node:path';
import vm from 'node:vm';
import { article, blogRow } from '../src/server/blog.js';
import { page, P } from '../src/server/shell.mjs';

const publicDir = resolve('dist/public');
const { urls, fontFaces, drowner }: { urls: Record<string, string>; fontFaces: string[]; drowner: string } =
  JSON.parse(await readFile('templates/assets.json', 'utf8'));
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

test('public output contains the static portfolio and excludes backend files', async () => {
  const output = await files(publicDir);
  const core = ['index.html', 'about/index.html', 'work/index.html', 'socials/index.html', '404.html'];
  const context = vm.createContext({}); context.window = context;
  vm.runInContext(await readFile('content.js', 'utf8'), context);
  const posts = Object.keys(context.SITE.posts).map(slug => `post/${slug}/index.html`);
  const allowed = new Set([...core, ...posts, 'apple-touch-icon.png', 'crackle-mask.png', 'favicon.ico', 'favicon.svg',
    'grain-dark.png', 'grain-light.png', 'letterpress-mask.png', 'social-preview.png',
    'content.js', 'pages.js', 'navigation.js', 'robots.txt']);
  for (const file of [...core, ...posts]) assert.ok(output.includes(file), `Missing original page ${file}`);
  const fingerprinted = /^assets\/[\w-]+\.[a-f0-9]{16}\.(?:otf|woff2|ico|png|svg|js|txt)$/;
  for (const file of output) {
    assert.ok(allowed.has(file) || /^fonts\/[^/]+\.(?:otf|ttf|woff2?)$/.test(file) || fingerprinted.test(file),
      'Unexpected public output ' + file);
  }
  assert.equal(output.some(file => /^(?:api|src|scripts|tests|templates|db|server|garden|reviews)\//.test(file)), false);
  for (const file of ['content.js', 'pages.js', 'navigation.js', ...core, ...posts]) {
    assert.equal(await readFile(resolve(publicDir, file), 'utf8'), await readFile(file, 'utf8'), `${file} must match the static frontend`);
  }
});

test('only content-hashed static assets are immutable and all font files are local', async () => {
  const output = (await files(publicDir)).filter(file => file.startsWith('assets/'));
  const expected = new Set(Object.values(urls));
  for (const face of fontFaces) {
    const url = /url\("(\/assets\/[^"]+\.woff2)"\)/.exec(face)?.[1];
    assert.ok(url && face.includes('unicode-range:'));
    expected.add(url);
  }
  for (const font of ['archivo-black', 'newsreader', 'jetbrains-mono']) {
    const license = output.find(file => file.startsWith('assets/' + font + '-license.') && file.endsWith('.txt'));
    assert.ok(license);
    expected.add('/' + license);
  }
  assert.deepEqual(new Set(output.map(file => '/' + file)), expected);
  for (const url of expected) {
    const bytes = await readFile(resolve(publicDir, url.slice(1)));
    const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
    assert.equal(url.split('.')[1], hash, url);
    const { status, headers } = await request(url, 'HEAD');
    assert.equal(status, 200, url);
    assert.equal(headers['cache-control'], 'public, max-age=31536000, immutable', url);
    if (url.endsWith('.woff2')) assert.equal(headers['content-type'], 'font/woff2');
  }
  for (const path of ['/', '/navigation.js', '/grain-dark.png', '/fonts/Drowner-Free.otf']) {
    assert.equal((await request(path, 'HEAD')).headers['cache-control'], 'public, max-age=0, must-revalidate');
  }
  for (const [source, url] of Object.entries(urls)) {
    assert.deepEqual(await readFile(resolve(publicDir, url.slice(1))), await readFile(source));
  }
  // Only weights a face can never show are removed, and only where that is lossless.
  const face = (name: string) => output.find(file => file.startsWith('assets/' + name + '.'))!;
  const size = async (name: string, pkg: string) => [
    (await readFile(resolve(publicDir, face(name)))).length,
    (await readFile(resolve('node_modules', pkg, 'files', name + '.woff2'))).length,
  ];
  const [upright, original] = await size('newsreader-latin-standard-normal', '@fontsource-variable/newsreader');
  assert.equal(upright, original);
  const newsreaderSize = async (variant: string) =>
    (await readFile(resolve(publicDir, face('newsreader-english-' + variant)))).length;
  assert.ok(await newsreaderSize('medium') < await newsreaderSize('variable') / 2);
  for (const style of ['normal', 'italic']) {
    const bytes = async (subset: string) =>
      (await readFile(resolve(publicDir, face(`newsreader-${subset}-standard-${style}`)))).length;
    assert.ok(await bytes('english') < (await bytes('latin')) * .65, style);
  }
  for (const [name, pkg] of [['newsreader-latin-standard-italic', '@fontsource-variable/newsreader'],
    ['jetbrains-mono-latin-wght-normal', '@fontsource-variable/jetbrains-mono']]) {
    const [trimmed, source] = await size(name, pkg);
    assert.ok(trimmed < source * .8, name);
  }
});

function checkAssets(html: string) {
  assert.doesNotMatch(html, /fonts\.(?:googleapis|gstatic)\.com|\{\{asset:|\/fonts\/Drowner/);
  for (const url of Object.values(urls)) assert.ok(html.includes(url), url);
  for (const face of fontFaces) assert.ok(html.includes(face));
  assert.doesNotMatch(html, /Drowner-Free|\{\{drowner\}\}|href="undefined"/);
  assert.equal(Buffer.from(drowner, 'base64').toString('ascii', 0, 4), 'wOF2');
  assert.equal(html.split('data:font/woff2;base64,' + drowner).length - 1, 1);
  for (const file of ['grain-dark.png', 'grain-light.png', 'letterpress-mask.png', 'crackle-mask.png']) {
    assert.ok(html.includes(`<link rel="preload" href="${urls[file]}" as="image"`));
    if (file.endsWith('-mask.png')) {
      const tag = html.split('>').find(part => part.includes(`href="${urls[file]}"`));
      assert.ok(tag?.includes('fetchpriority="high"') && tag.includes('crossorigin'));
    }
  }
  for (const [, url] of html.matchAll(/<link rel="preload" href="([^"]+)" as="font"[^>]*>/g)) {
    assert.ok(fontFaces.some(face => face.includes(url)), url);
  }
}

function graph(html: string) {
  return JSON.parse(html.match(/id="structured-data">(.+?)<\/script>/)![1])['@graph'];
}

test('About identifies the portfolio author and the homepage stays minimal', async () => {
  const home = (await request('/')).body;
  assert.match(home, /<title>Ben Charest - Software Engineer<\/title>/);
  assert.match(home, /<meta name="google-site-verification" content="[^"]+" \/>/);
  assert.match(home, /<main class="home"><h1 [^>]+><span>ben<\/span> <span>charest<\/span><\/h1><\/main>/);
  const about = (await request('/about/')).body;
  assert.match(about, /<title>Ben Charest - About<\/title>/);
  const [person, website, profile] = graph(about);
  assert.deepEqual(person, graph(home)[0]);
  assert.equal(person.name, 'Ben Charest');
  assert.equal(person.alternateName, 'Benjamin Charest');
  assert.equal(person.url, profile.url);
  assert.deepEqual(graph(home)[2].mainEntity, profile.mainEntity);
  assert.equal(person.worksFor.name, 'Netflix');
  assert.equal(person.alumniOf.name, 'Georgia Institute of Technology');
  assert.ok(person.knowsAbout.includes('Distributed systems'));
  assert.equal(profile['@type'], 'ProfilePage');
  assert.equal(profile.mainEntity['@id'], person['@id']);
  assert.deepEqual(profile.mainEntity, website.author);
});

test('indexable pages share their title and canonical across HTML, social tags and JSON-LD', () => {
  const titles = new Set<string>();
  for (const key of keys) {
    const html = page(key);
    const [, , webPage] = graph(html);
    const url = 'https://www.bencharest.com' + (key === 'home' ? '/' : '/' + key + '/');
    assert.equal(webPage.url, url);
    assert.ok(html.includes('<link rel="canonical" href="' + url + '"'));
    assert.ok(html.includes('<meta property="og:url" content="' + url + '"'));
    const title = P.escape(webPage.name);
    assert.ok(html.includes('<title>' + title + '</title>'));
    assert.ok(html.includes('<meta property="og:title" content="' + title + '"'));
    assert.ok(html.includes('<meta name="twitter:title" content="' + title + '"'));
    titles.add(title);
  }
  assert.equal(titles.size, keys.length);
});

test('static aliases redirect once and retain query parameters', async () => {
  for (const route of ['/', '/about/', '/work/', '/socials/']) {
    const aliases = [route + 'index.html'];
    if (route !== '/') aliases.push(route.slice(0, -1));
    for (const alias of aliases) {
      const res = await request(alias + '?ref=one%20two');
      assert.equal(res.status, 308);
      assert.equal(res.headers.location, route + '?ref=one%20two');
    }
    assert.equal((await request(route)).status, 200);
  }
  assert.equal((await request('/missing/index.html')).status, 404);
});

test('static metadata and navigation point to the dynamic blog without embedding drafts', async () => {
  for (const file of ['index.html', 'about/index.html', 'work/index.html', 'socials/index.html']) {
    const html = await readFile(resolve(publicDir, file), 'utf8');
    checkAssets(html);
    assert.match(html, /rel="preload" href="\/assets\/archivo-black-latin-400-normal\./);
    if (file === 'index.html') assert.doesNotMatch(html, /rel="preload" href="\/assets\/(?:newsreader|jetbrains)/);
    else assert.match(html, /rel="preload" href="\/assets\/newsreader-english-standard-normal\./);
    assert.doesNotMatch(html, /rel="preload" href="\/assets\/newsreader-latin/);
    assert.match(html, /<title>[^<]+<\/title>/);
    assert.match(html, /<link rel="canonical" href="https:\/\/www\.bencharest\.com\//);
    const nav = /<nav id="primary-nav"[\s\S]*?<\/nav>/.exec(html)?.[0];
    assert.ok(nav);
    assert.deepEqual([...nav.matchAll(/data-route="([^"]+)"/g)].map(match => match[1]), keys);
    assert.equal(html.includes('data-server-rendered'), false);
  }
  const context = vm.createContext({}); context.window = context;
  vm.runInContext(await readFile('content.js', 'utf8'), context);
  vm.runInContext(await readFile('pages.js', 'utf8'), context);
  assert.deepEqual(Array.from(context.Portfolio.keys), keys);
  assert.equal(context.Portfolio.render('blog').includes('/post/letting-agents-write-code/'), false);
  assert.equal(context.Portfolio.route('/post/letting-agents-write-code/').key, 'notfound');
  assert.match(context.Portfolio.render('blog'), /aria-live/);
});

test('the reader serves the escaped title and body in one scrolling region', () => {
  const html = article({
    id: 'draft', entryId: 'entry', createdAt: new Date(), kind: 'blog_post', slug: 'sample',
    title: 'Paper & ink (a <test>)', tags: ['engineering'], summary: 'A short summary.',
    body: 'Opening paragraph.', metadata: {},
  });
  assert.ok(html.includes('<title>Paper &amp; ink (a &lt;test&gt;) — Ben Charest</title>'));
  assert.ok(html.includes('<h1 class="title">Paper &amp; ink <em>(a &lt;test&gt;)</em></h1>'));
  assert.ok(html.includes('<p class="category">Engineering</p>'));
  assert.ok(!html.includes('<nav id="primary-nav"'));
  assert.ok(html.includes('<a class="post-back" href="/blog/">← All posts</a>'));
  const reader = html.slice(html.indexOf('<article class="sheet">'), html.indexOf('</article>'));
  assert.match(reader, /class="post-back"[\s\S]*class="reader"[^>]*tabindex="0">\s*<header id="article-cover"/);
  assert.match(reader, /<h1 class="title">[\s\S]*<p class="dek">A short summary\.<\/p>\s*<\/header>\s*<div class="body" id="reading-start"><p>Opening paragraph\.<\/p>/);
  assert.deepEqual(reader.match(/<a href="#[^"]+">Back to top ↑<\/a>/g), ['<a href="#article-cover">Back to top ↑</a>']);
  assert.doesNotMatch(html, /class="byline"|Private draft/);
  assert.ok(html.includes('<meta name="author" content="Ben Charest"'));
  assert.ok(html.includes('content="noindex, nofollow"'));
});

test('published articles distinguish writing from publication in HTML and JSON-LD', () => {
  const publishedAt = new Date('2026-12-14T06:23:51.139Z');
  const post = {
    id: 'post', kind: 'blog_post' as const, slug: 'sample', path: '/post/sample/',
    title: 'letting agents write code (or, serious vibecoding)', summary: 'Only on the cover.',
    tags: ['engineering'], metadata: { writtenOn: '2026-05-26' },
    createdAt: new Date(), publishedAt, updatedAt: publishedAt, body: 'Article text.',
  };
  const row = blogRow(post);
  const html = article(post);
  const time = 'Engineering · <time datetime="2026-12-14T06:23:51.139Z">Dec 13, 2026</time>';
  assert.ok(row.includes(time));
  assert.ok(html.includes(time));
  const posting = graph(html).at(-1);
  const [person] = graph(html);
  assert.equal(posting.author['@id'], person['@id']);
  assert.equal(person.url, 'https://www.bencharest.com/about/');
  assert.ok(html.includes('<a href="/about/" rel="author">Ben Charest</a>'));
  assert.equal(posting.dateCreated, '2026-05-26');
  assert.equal(posting.datePublished, publishedAt.toISOString());
  assert.ok(!('dateModified' in posting));
  assert.ok(row.includes('>Letting agents write code (or, Serious vibecoding)</a>'));
  assert.ok(!row.includes('Only on the cover.'));
  const indexHtml = page('blog', { main: P.blogPage('<ul>' + row + '</ul>') });
  checkAssets(indexHtml);
  assert.match(indexHtml, /rel="preload" href="\/assets\/newsreader-english-medium\./);
  assert.doesNotMatch(indexHtml, /rel="preload" href="\/assets\/newsreader-english-(standard|variable)/);
  assert.match(page('blog'), /rel="preload" href="\/assets\/newsreader-english-standard-normal\./);
});

test('an undated article uses its first publication date in Pacific time', () => {
  const html = article({
    id: 'post', kind: 'blog_post', slug: 'sample', path: '/post/sample/', title: 'Sample',
    metadata: {}, body: 'Paragraph.', summary: '', tags: [], createdAt: new Date(),
    publishedAt: new Date('2026-01-01T03:00:00Z'), updatedAt: new Date('2026-01-04T00:00:00Z'),
  });
  checkAssets(html);
  assert.equal(graph(html).at(-1).dateModified, '2026-01-04T00:00:00.000Z');
  assert.doesNotMatch(html, /rel="preload" href="\/assets\/archivo-black/);
  assert.match(html, /rel="preload" href="\/assets\/jetbrains-mono-latin-wght-normal\./);
  assert.ok(html.includes('<time datetime="2026-01-01T03:00:00.000Z">Dec 31, 2025</time>'));
});

test('NAS serves the static frontend without a database and keeps API failures private', async () => {
  for (const path of ['/', '/about/', '/work/', '/socials/']) assert.equal((await request(path)).status, 200, path);
  for (const path of ['/post/NOT-VALID/', '/figures/task-lifecycle.svg', '/missing-page', '/garden/', '/reviews/music/', '/src/server/server.ts', '/dist/runtime.json', '/.env.local', '/db/migrations/001_garden.sql']) {
    assert.equal((await request(path)).status, 404, path);
  }
  for (const path of ['/api/content/entries', '/api/garden/notes', '/blog/', '/post/a-post/', '/sitemap.xml']) {
    const response = await request(path);
    assert.equal(response.status, 503, path); assert.equal(response.headers['cache-control'], 'no-store');
    assert.doesNotMatch(response.body, /DATABASE_URL|postgres(?:ql)?:\/\/|password|stack trace|node_modules/i);
  }
  assert.equal((await request('/')).status, 200);
});

test('NAS HEAD and unsupported methods retain their API behavior', async () => {
  const home = await request('/', 'HEAD'); assert.equal(home.status, 200); assert.equal(home.body, '');
  const api = await request('/api/content/entries', 'HEAD'); assert.equal(api.status, 503); assert.equal(api.body, '');
  for (const method of ['POST', 'TRACE']) {
    for (const path of ['/', '/api/content/entries']) {
      const response = await request(path, method);
      assert.equal(response.status, 405); assert.equal(response.headers.allow, 'GET, HEAD');
    }
  }
});
