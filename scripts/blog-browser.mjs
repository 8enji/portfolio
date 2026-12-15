// Read-only. Run against a built server with at least one published post.
// --baseline collects the same timings on older builds without behavior checks.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = process.env.BLOG_ORIGIN ?? 'http://127.0.0.1:3000';
const runs = Number(process.env.RUNS ?? 5);
const latency = Number(process.env.LATENCY_MS ?? 100);
const baseline = process.argv.includes('--baseline');
const fromHome = process.argv.includes('--from-home');
const browser = await chromium.launch({ channel: 'chromium' });

async function journey(width, verify) {
  const mobile = width < 1024;
  const page = await browser.newPage({ viewport: { width, height: 844 }, isMobile: mobile, hasTouch: mobile });
  page.setDefaultTimeout(10000);
  const requests = [];
  const fragments = [];
  const errors = [];
  page.on('request', r => {
    requests.push(r.resourceType());
    if (r.resourceType() === 'fetch') fragments.push(new URL(r.url()).pathname);
  });
  page.on('pageerror', e => errors.push(e.message));
  const session = await page.context().newCDPSession(page);
  await session.send('Network.emulateNetworkConditions', {
    offline: false, latency, downloadThroughput: 1250000, uploadThroughput: 500000,
  });
  // Use a shared time origin across hard navigations. End on the frame after
  // the destination title has entered the viewport, excluding input setup.
  await page.addInitScript(() => document.addEventListener('click', () => {
    sessionStorage.start = performance.timeOrigin + performance.now();
  }, true));
  async function follow(selector, title) {
    const link = page.locator(selector).first();
    if (mobile) await link.tap({ noWaitAfter: true });
    else await link.click({ noWaitAfter: true });
    await page.waitForFunction(selector => {
      const rect = document.querySelector(selector)?.getBoundingClientRect();
      return rect && rect.top < innerHeight && rect.bottom > 0 &&
        Number(getComputedStyle(document.getElementById('page')).opacity) > 0.5;
    }, title);
    const elapsed = await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() =>
      resolve(Math.round(performance.timeOrigin + performance.now() - Number(sessionStorage.start))))));
    await page.waitForTimeout(400); // Fixed observation window for secondary requests.
    return elapsed;
  }

  await page.goto(new URL(fromHome ? '/' : '/blog/', origin).href);
  let blog;
  if (fromHome) {
    await page.waitForTimeout(500);
    if (verify) assert.ok(fragments.includes('/blog/'), 'Start loading the index before a tap');
    blog = await follow('[data-route=blog]', '.blog .title');
  }
  await page.waitForSelector('.blog .title');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(150);
  const fcp = await page.evaluate(() => performance.getEntriesByName('first-contentful-paint')[0]?.startTime);
  if (verify) assert.ok(fragments.includes(await page.locator('.blog .title').first().getAttribute('href')),
    'Start loading the first post before a tap');
  const post = await follow('.blog .title', '.post .title');
  const path = new URL(page.url()).pathname;
  assert.match(path, /^\/post\//);
  assert.match(await page.locator('#structured-data').textContent(), /BlogPosting/);
  assert.equal(new URL(await page.locator('[rel=canonical]').getAttribute('href')).pathname, path);
  const back = await follow('.post-back', '.blog .title');
  assert.doesNotMatch(await page.locator('#structured-data').textContent(), /BlogPosting/);
  const stats = { width, fcp, ...(fromHome && { blog }), post, back,
    documents: requests.filter(type => type === 'document').length, requests: requests.length };
  if (!baseline) assert.equal(stats.documents, 1);

  if (verify) {
    await page.goBack();
    await page.waitForSelector('.reader');
    assert.equal(await page.evaluate(() => document.activeElement.matches('main.post')), true);
    const position = () => page.evaluate(() => window.scrollY || document.querySelector('.reader').scrollTop);
    await page.keyboard.press('PageDown');
    await page.waitForTimeout(400);
    const offset = await position();
    await page.goBack();
    await page.waitForSelector('.blog .title');
    await page.goForward();
    await page.waitForSelector('.reader');
    assert.ok(Math.abs(await position() - offset) < 2, 'Forward should restore reading position');
    assert.equal(fragments.filter(url => url === '/blog/').length, fromHome ? 1 : 0, 'Reuse the index');
    assert.equal(fragments.filter(url => url === path).length, 1, 'Reuse the article');
    for (const image of await page.locator('.diagram img').all()) {
      await image.scrollIntoViewIfNeeded();
      await image.evaluate(el => el.decode());
      const src = await image.evaluate(el => new URL(el.currentSrc).pathname);
      assert.ok(src.startsWith(path + 'figures/'));
      assert.equal(src.endsWith('-mobile.svg'), mobile);
    }
    const top = page.locator('.signoff a[href="#reading-start"]');
    await top.scrollIntoViewIfNeeded();
    const end = await position();
    await top.click();
    await page.waitForURL('**/#reading-start');
    await page.goBack();
    assert.ok(Math.abs(await position() - end) < 2, 'Back should undo the jump to the top');
    await page.locator('.signoff a[href="/blog/"]').click();
    await page.waitForSelector('.blog .title');
    if (mobile) {
      await page.locator('[data-route=home]').tap();
      await page.locator('[data-route=blog]').tap();
      await page.waitForURL('**/blog/');
      await page.goBack();
      await page.waitForFunction(() => document.querySelector('.stack')?.scrollTop === 0);
      await page.goForward();
      await page.waitForSelector('body[data-page=blog]');
      const fetches = requests.filter(t => t === 'fetch').length;
      await page.setViewportSize({ width: 1366, height: 844 });
      await page.waitForSelector('main.blog');
      assert.equal(requests.filter(t => t === 'fetch').length, fetches, 'resize should be local');
    }
    assert.equal(requests.filter(t => t === 'document').length, 1);
  }
  assert.deepEqual(errors, []);
  await page.close();
  return stats;
}

// Hold the homepage prefetch across two clicks and a change of destination.
// Mock time only after navigation so expiry doesn't add 30 seconds to the run.
async function checkPrefetch() {
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const held = Promise.withResolvers();
  let loads = 0;
  await page.route('**/blog/', async route => {
    if (++loads === 1) await held.promise;
    await route.continue();
  });
  await page.goto(origin);
  const blog = page.locator('[data-route=blog]');
  await blog.click();
  await page.locator('[data-route=work]').click();
  const finished = page.waitForResponse('**/blog/');
  held.resolve();
  await (await finished).finished();
  await blog.click();
  await page.waitForSelector('.blog .title');
  assert.equal(loads, 1, 'A click shares a pending prefetch even across a detour');
  await page.goBack();
  await page.waitForSelector('main.work');
  await page.clock.setFixedTime(Date.now() + 31_000);
  await blog.click();
  await page.waitForSelector('.blog .title');
  assert.equal(loads, 2, 'Expired entries must refetch');
  await page.close();
}

try {
  if (!baseline) await checkPrefetch();
  for (const width of [1366, 390]) {
    const measurements = [];
    for (let i = 0; i < runs; i++) measurements.push(await journey(width, !baseline && i === 0));
    console.table(measurements);
  }
} finally {
  await browser.close();
}
