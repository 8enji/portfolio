// Run twice with the same preview URL, once before and once after deleting
// the spike tag. This probe only reads public URLs. It never issues a purge.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = new URL(process.argv[2]).origin;
const fragment = 'application/vnd.bencharest.page+json';
const rows = [];
async function read(path, accept) {
  const start = performance.now();
  const r = await fetch(origin + path, { headers: { accept }, redirect: 'manual' });
  const body = await r.text();
  const render = r.headers.get('x-spike-render');
  assert.ok(render, 'Expected the disposable fixture deployment');
  const cache = r.headers.get('x-vercel-cache');
  rows.push({ path, accept: accept === fragment ? 'json' : accept, status: r.status,
    cache, render: render.slice(0, 8), ms: Math.round(performance.now() - start) });
  return { r, body, render, cache };
}

const renders = new Set();
async function checkHit(path, accept) {
  const first = await read(path, accept);
  const second = await read(path, accept);
  assert.equal(first.r.status, 200);
  if (process.argv.includes('--after-delete')) assert.equal(first.cache, 'REVALIDATED', path);
  const type = accept === fragment ? 'application/json' : accept;
  assert.ok(first.r.headers.get('content-type').startsWith(type));
  assert.equal(second.cache, 'HIT', path);
  assert.equal(second.body, first.body);
  assert.equal(second.render, first.render);
  renders.add(first.render);
  return first.body;
}
for (const [path, sample] of [['/blog/', 0], ['/blog/?page=2', 20], ['/post/sample-0/', 0]]) {
  for (const accept of ['text/html', fragment]) {
    const body = await checkHit(path, accept);
    const html = accept === fragment ? JSON.parse(body).main : body;
    assert.match(html, new RegExp('Synthetic post ' + sample + '<'));
  }
}
for (const file of ['task-lifecycle.svg', 'task-lifecycle-mobile.svg']) {
  await checkHit('/post/sample-0/figures/' + file, 'image/svg+xml');
}
assert.equal(renders.size, 8);
for (const [path, status] of [['/blog', 308], ['/blog/?page=3', 404], ['/post/missing/', 404],
  ['/post/sample-0/figures/context-architecture.svg', 404], ['/post/sample-1/figures/task-lifecycle.svg', 404],
  ['/post/unavailable/', 503], ['/api/content/entries', 200], ['/sitemap.xml', 200]]) {
  const a = await read(path, 'text/html');
  const b = await read(path, 'text/html');
  assert.equal(a.r.status, status);
  assert.equal(b.r.headers.get('cache-control'), 'no-store');
  assert.notEqual(a.render, b.render);
}
console.table(rows);

const browser = await chromium.launch({ channel: 'chromium' });
try {
  for (const width of [1366, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, isMobile: width === 390, hasTouch: width === 390 });
    const responses = [];
    page.on('response', r => {
      if (r.request().resourceType() === 'fetch') responses.push([new URL(r.url()).pathname, r.headers()['x-vercel-cache']]);
    });
    await page.goto(origin);
    await page.locator('[data-route=blog]').click();
    await page.locator('.blog .title').first().click();
    await page.locator('.post-back').click();
    await page.waitForSelector('.blog .title');
    console.log(width, responses);
    assert.deepEqual(responses, [['/blog/', 'HIT'], ['/post/sample-0/', 'HIT']]);
    await page.close();
  }
} finally { await browser.close(); }
