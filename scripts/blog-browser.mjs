// Read-only. Run against a built server with at least one published post.
// --baseline collects the same timings on older builds without behavior checks.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = process.env.BLOG_ORIGIN ?? 'http://127.0.0.1:3000';
const runs = Number(process.env.RUNS ?? 5);
const latency = Number(process.env.LATENCY_MS ?? 100);
const baseline = process.argv.includes('--baseline');
const replay = process.argv.includes('--replay');
const fromHome = replay || process.argv.includes('--from-home');
const trace = replay || process.argv.includes('--trace');
const browser = await chromium.launch({ channel: 'chromium' });

async function checkFullBleed(page) {
  const layout = await page.evaluate(() => {
    const paper = document.querySelector('.paper').getBoundingClientRect();
    const main = document.querySelector('main').getBoundingClientRect();
    return { above: -paper.top, below: paper.bottom - innerHeight, top: main.top, bottom: main.bottom - innerHeight };
  });
  assert.ok(layout.above > 0 && layout.below > 0, 'Artwork extends beyond both viewport edges');
  assert.ok(Math.abs(layout.top) < 1 && Math.abs(layout.bottom) < 1, 'Page content fills the visible viewport');
}

async function journey(width, verify, recordings, replayMs) {
  const mobile = width < 1024;
  const page = await browser.newPage({ viewport: { width, height: 844 }, isMobile: mobile, hasTouch: mobile });
  page.setDefaultTimeout(10000);
  const requests = [];
  const fragments = [];
  const responses = new Map();
  const timings = [];
  const replayed = new Set();
  const errors = [];
  page.on('request', r => {
    requests.push(r.resourceType());
    if (r.resourceType() === 'fetch') fragments.push(new URL(r.url()).pathname);
  });
  page.on('pageerror', e => errors.push(e.message));
  if (trace) page.on('response', response => {
    if (response.request().headers().accept !== 'application/vnd.bencharest.page+json') return;
    responses.set(response.url(), { cache: response.headers()['x-vercel-cache'],
      requestId: response.headers()['x-vercel-id']?.split('::').at(-1) });
    if (recordings && replayMs === undefined && response.ok()) {
      recordings.set(response.url(), response.json());
    }
  });
  // Keep public markup identical between the two replays. Only vary the
  // time before releasing the fragment to the browser.
  if (replayMs !== undefined) {
    await page.route(url => recordings.has(url.href), async route => {
      assert.equal(route.request().resourceType(), 'fetch');
      replayed.add(route.request().url());
      await new Promise(resolve => setTimeout(resolve, replayMs));
      await route.fulfill({ json: await recordings.get(route.request().url()) });
    });
  }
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
      const title = document.querySelector('#page ' + selector);
      const rect = title?.getBoundingClientRect();
      return rect && rect.top < innerHeight && rect.bottom > 0 &&
        Number(getComputedStyle(title.closest('.entries, .sheet') ?? title).opacity) > 0.5 &&
        Number(getComputedStyle(title.closest('li') ?? title).opacity) > 0.5 &&
        Number(getComputedStyle(document.getElementById('page')).opacity) > 0.5;
    }, title);
    const elapsed = await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() =>
      resolve(Math.round(performance.timeOrigin + performance.now() - Number(sessionStorage.start))))));
    if (trace) {
      const timing = await page.evaluate(() => {
        const url = location.href;
        const entry = performance.getEntriesByName(url).find(e => e.initiatorType === 'fetch');
        const click = Number(sessionStorage.start) - performance.timeOrigin;
        return { url, path: location.pathname, ...(entry && {
          lead: Math.round(click - entry.startTime),
          firstByte: Math.round(entry.responseStart - entry.startTime),
          transfer: Math.round(entry.responseEnd - entry.responseStart),
          remaining: Math.max(0, Math.round(entry.responseEnd - click)),
        }) };
      });
      const { url, ...metrics } = timing;
      timings.push({ ...metrics, visible: elapsed, ...responses.get(url) });
    }
    await page.waitForTimeout(400); // Fixed observation window for secondary requests.
    return elapsed;
  }

  await page.goto(new URL(fromHome ? '/' : '/blog/', origin).href);
  const preview = page.locator('meta[property="og:image"]');
  const originalImage = await preview.getAttribute('content');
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
  if (trace) {
    console.log(width, replayMs === undefined ? 'live' : `replay +${replayMs} ms`);
    console.table(timings);
  }
  if (recordings) {
    const seen = replayMs === undefined ? recordings : replayed;
    assert.ok(seen.has(new URL('/blog/', origin).href) && seen.has(new URL(path, origin).href));
    await Promise.all(recordings.values());
  }
  if (!baseline) assert.equal(stats.documents, 1);

  if (verify) {
    assert.match(originalImage, /\/assets\/social-preview\.[a-f0-9]{16}\.png$/);
    assert.equal(await preview.getAttribute('content'), originalImage);
    await page.goBack();
    await page.waitForSelector('.reader');
    assert.equal(await page.evaluate(() => document.activeElement.matches('main.post')), true);
    const reader = page.locator('main.post .reader');
    const position = () => reader.evaluate(el => el.scrollTop);
    const backTop = () => page.locator('main.post .post-back').evaluate(el => el.getBoundingClientRect().top);
    await page.locator('main.post .sheet').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
    const initialBack = await backTop();
    assert.ok(initialBack >= 0);
    assert.ok(await reader.evaluate(el => {
      const sheet = el.closest('.sheet').getBoundingClientRect();
      const header = el.querySelector('header').getBoundingClientRect();
      const body = el.querySelector('.body').getBoundingClientRect();
      return sheet.width > innerWidth * .9 && sheet.left > 0 && sheet.right < innerWidth &&
        Math.abs(header.left - body.left) < 1 && body.width <= 661 && el.scrollWidth === el.clientWidth;
    }), 'The sheet should frame one readable column without horizontal scrolling');
    if (mobile) assert.ok(await page.locator('main.post').evaluate(post => {
      // Safari clips fixed shadows at the toolbar, outside the screenshot area.
      const frame = getComputedStyle(post.querySelector('.sheet'));
      const shadow = getComputedStyle(post, '::before');
      return shadow.position === 'absolute' && shadow.content !== 'none' &&
        shadow.boxShadow !== 'none' && frame.boxShadow === 'none' &&
        shadow.inset === frame.inset && shadow.borderRadius === frame.borderRadius;
    }), 'The page should cast a single shadow matching the mobile sheet');
    await page.keyboard.press('Tab');
    assert.ok(await page.locator('.post-back').evaluate(el => el === document.activeElement));
    if (mobile) await checkFullBleed(page);
    await page.keyboard.press('PageDown');
    const offset = await position();
    if (await reader.evaluate(el => el.scrollHeight > el.clientHeight)) {
      assert.ok(offset > 0, 'PageDown should scroll the article with All posts focused');
    }
    assert.ok(Math.abs(await backTop() - initialBack) < 1, 'All posts should stay in place');
    if (mobile) await checkFullBleed(page);
    await page.goBack();
    await page.waitForSelector('.blog .title');
    await page.goForward();
    await page.waitForSelector('.reader');
    assert.ok(Math.abs(await position() - offset) < 2, 'Forward should restore reading position');
    assert.equal(fragments.filter(url => url === '/blog/').length, fromHome ? 1 : 0, 'Reuse the index');
    assert.equal(fragments.filter(url => url === path).length, 1, 'Reuse the article');
    for (const image of await page.locator('.diagram img').all()) {
      assert.equal(await image.getAttribute('loading'), 'lazy');
      await image.scrollIntoViewIfNeeded();
      await image.evaluate(el => el.decode());
      const src = await image.evaluate(el => new URL(el.currentSrc).pathname);
      assert.ok(src.startsWith(path + 'figures/'));
      assert.equal(src.endsWith('-mobile.svg'), mobile);
    }
    const target = '#article-cover';
    const top = page.getByRole('link', { name: 'Back to top ↑' });
    assert.equal(await top.getAttribute('href'), target);
    await top.scrollIntoViewIfNeeded();
    const end = await position();
    await top.click();
    await page.waitForURL('**/' + target);
    assert.ok(await position() < 2, 'Back to top should reset the active scroller');
    assert.ok(await page.locator(target).evaluate(el => el === document.activeElement), 'Focus should follow the jump');
    if (mobile) {
      await checkFullBleed(page);
      assert.ok(await page.locator('.post-back').evaluate(el => el.getBoundingClientRect().top >= 0));
    }
    await page.goBack();
    assert.ok(Math.abs(await position() - end) < 2, 'Back should undo the jump to the top');
    await page.goForward();
    assert.ok(await position() < 2, 'Forward should return to the headline');
    await page.goBack();
    assert.ok(Math.abs(await position() - end) < 2, 'The footer position should survive repeated visits');
    await page.locator('.signoff a[href="/blog/"]').click();
    await page.waitForSelector('.blog .title');
    assert.equal(await page.locator('.rail-dot').count(), 1);
    await page.locator('[data-route=work]').click();
    await page.waitForSelector('main.work');
    assert.equal(await page.locator('[aria-current=page]').getAttribute('data-route'), 'work');
    if (mobile) {
      await page.locator('[data-route=home]').tap();
      await page.locator('[data-route=blog]').tap();
      await page.waitForURL('**/blog/');
      await page.goBack();
      await page.waitForSelector('main.home');
      assert.equal(await page.locator('main').count(), 1);
      await checkFullBleed(page);
      assert.equal(await page.locator('[aria-current=page]').getAttribute('data-route'), 'home');
      await page.goForward();
      await page.waitForSelector('main.blog .title');
      const index = await page.locator('main.blog').elementHandle();
      const fetches = requests.filter(t => t === 'fetch').length;
      await page.setViewportSize({ width: 1366, height: 844 });
      await page.waitForFunction(() => getComputedStyle(document.querySelector('.rail')).writingMode === 'vertical-rl');
      assert.equal(await page.evaluate(() => window.scrollY), 0, 'Desktop has no extra document offset');
      assert.ok(await index.evaluate(el => el.isConnected), 'Resize should preserve the mounted index');
      assert.equal(requests.filter(t => t === 'fetch').length, fetches, 'resize should be local');
    }
    assert.equal(requests.filter(t => t === 'document').length, 1);
  }
  assert.deepEqual(errors, []);
  await page.close();
  return stats;
}

// Read real animations at first reveal and at landmark focus. A delayed script
// or network response must not move these assertions past the last frame.
async function checkMotion(width) {
  const mobile = width < 1024;
  const page = await browser.newPage({ viewport: { width, height: 844 }, isMobile: mobile, hasTouch: mobile });
  page.setDefaultTimeout(10000);
  await page.addInitScript(() => {
    function record() {
      const main = document.querySelector('main');
      const outgoing = document.querySelector('.departing');
      window.exit = outgoing && {
        inert: outgoing.inert,
        duration: outgoing.getAnimations()[0]?.effect.getTiming().duration,
      };
      window.entrance = main.getAnimations({ subtree: true })
        .filter(animation => !(animation instanceof CSSTransition || animation instanceof CSSAnimation))
        .map(({ effect }) => {
          const { duration, delay, easing, fill } = effect.getTiming();
          const [start, end] = effect.getKeyframes();
          return [effect.target.tagName, duration, delay, easing, fill, start.transform, start.opacity, end.opacity];
        });
    }
    document.addEventListener('readystatechange', () => {
      if (document.readyState !== 'interactive') return;
      const root = document.documentElement;
      if (!root.classList.contains('preparing')) return record();
      const observer = new MutationObserver(() => {
        if (root.classList.contains('preparing')) return;
        observer.disconnect();
        record();
      });
      observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    });
    document.addEventListener('focusin', event => {
      if (event.target.matches('main')) record();
    });
  });

  async function check(selector) {
    await page.waitForFunction(() => window.entrance !== undefined);
    if (mobile) await checkFullBleed(page);
    const tags = await page.locator(selector).evaluateAll(items =>
      items.filter(item => item.getClientRects().length).map(item => item.tagName));
    assert.ok(tags.length, selector);
    const actual = await page.evaluate(() => window.entrance);
    assert.equal(Math.max(...actual.map(([, duration, delay]) => duration + delay)), 500,
      'Every page settles 500 ms after the first frame');
    const spread = tags.length > 1 ? 100 : 0;
    assert.deepEqual(actual, tags.map((tag, i) => [
      tag, 500 - spread, Math.round(spread * i / Math.max(1, tags.length - 1)),
      'cubic-bezier(0.28, 0.08, 0.22, 1)', 'backwards', mobile ? 'translateY(7px)' : 'translateY(10px)', '0', '1',
    ]), selector);
  }
  async function follow(selector) {
    const link = page.locator(selector).first();
    if (mobile) await link.tap();
    else await link.click();
  }

  try {
    await page.goto(new URL('/404.html', origin).href);
    await check('main h1, main .state');
    await page.goto(origin);
    await check('main .ben span');
    const cue = await page.locator('.scroll-cue').evaluate(el => {
      const style = getComputedStyle(el);
      return [style.transitionProperty, style.transitionDuration, style.transitionTimingFunction];
    });
    assert.deepEqual(cue, ['opacity', '0.24s', 'cubic-bezier(0.28, 0.08, 0.22, 1)']);
    for (const [key, selector] of [
      ['about', 'main.about h1, main.about p'],
      ['work', 'main.work h1, main.work .work-group'],
      ['socials', 'main.socials h1, main.socials ul'],
      ['blog', 'main.blog h1, main.blog .entries'],
    ]) {
      await follow(`[data-route=${key}]`);
      await page.waitForSelector(`main.${key}`);
      await check(selector);
      assert.deepEqual(await page.evaluate(() => window.exit), { inert: true, duration: 150 });
      await page.locator('main').evaluate(el => Promise.all(el.getAnimations({ subtree: true })
        .map(animation => animation.finished.catch(() => {}))));
      assert.equal(await page.locator('.departing').count(), 0, 'Remove the outgoing view before idle');
      const layout = await page.locator('main').evaluate(main => {
        const style = getComputedStyle(main);
        const content = main.firstElementChild.getBoundingClientRect();
        const start = main.getBoundingClientRect().top + parseFloat(style.paddingTop);
        const end = main.getBoundingClientRect().bottom - parseFloat(style.paddingBottom);
        return { top: content.top, expected: start + Math.max(0, (end - start - content.height) / 2) };
      });
      assert.ok(Math.abs(layout.top - layout.expected) < 1, `${key} should center when it fits and start at the top otherwise`);
      const links = await page.locator('main a').evaluateAll(items => items.every(link => {
        const style = getComputedStyle(link.querySelector('.platform') ?? link);
        return style.textDecorationLine.includes('underline') && style.textDecorationColor !== 'rgba(0, 0, 0, 0)';
      }));
      assert.ok(links, `${key} links should be underlined at rest`);
      if (key === 'socials') {
        assert.ok(await page.locator('.socials li a').evaluateAll(links => links.every(link =>
          getComputedStyle(link).textDecorationLine === 'none' &&
          getComputedStyle(link.querySelector('.handle')).textDecorationLine === 'none')));
        assert.ok(await page.locator('.socials a[target="_blank"] .platform').first()
          .evaluate(el => getComputedStyle(el, '::after').content.includes('↗')));
      }
      if (mobile && key === 'socials') {
        const size = await page.locator('.handle').first().evaluate(el => parseFloat(getComputedStyle(el).fontSize));
        assert.ok(size >= 15, 'Keep handles readable on small screens');
      }
      if (key === 'blog') {
        await page.waitForSelector('.blog .title');
        await page.evaluate(() => document.fonts.ready);
        assert.equal(await page.locator('.blog .entries li p').count(), 0, 'Keep summaries in the article header');
        const row = page.locator('.blog .title[href="/post/letting-agents-write-code/"]');
        if (!mobile && await row.count()) {
          await page.setViewportSize({ width: 1024, height: 768 });
          assert.ok(await row.evaluate(title => {
            const label = title.previousElementSibling.getBoundingClientRect();
            const rect = title.getBoundingClientRect();
            return label.right < rect.left && label.top >= rect.top && label.bottom <= rect.bottom &&
              rect.height <= Math.ceil(parseFloat(getComputedStyle(title).lineHeight));
          }), 'The date and original title should fit one row at the desktop breakpoint');
          await page.setViewportSize({ width, height: 844 });
        }
      }
    }
    await follow('.blog .title');
    await page.waitForSelector('.reader');
    await check('main.post .sheet');
    await page.reload();
    await check('main.post .sheet');
    // Existing links to the first paragraph should leave the frame in place.
    await page.evaluate(() => { location.hash = 'reading-start'; });
    await page.waitForURL('**/#reading-start');
    if (mobile) await checkFullBleed(page);
    assert.ok(await page.locator('.post-back').evaluate(el => el.getBoundingClientRect().top >= 0));
    await page.locator('.post-back').press('Enter');
    await page.waitForSelector('main.blog');
    assert.deepEqual(await page.evaluate(() => window.entrance), [], 'Keyboard navigation settles immediately');
    assert.equal(await page.evaluate(() => window.exit), null);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await follow('[data-route=work]');
    assert.deepEqual(await page.evaluate(() => window.entrance), [], 'Reduced motion skips entrances');
    assert.equal(await page.evaluate(() => window.exit), null);
  } finally {
    await page.close();
  }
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

// Tabs show italics on direct loads and client navigation. Everything a
// crawler reads stays plain.
async function checkTabTitles() {
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const social = () => page.locator('meta[property="og:title"]').getAttribute('content');
  try {
    const response = await page.goto(origin);
    assert.match(await response.text(), /<title>Ben Charest - Software Engineer<\/title>/);
    assert.equal(await page.title(), '𝐵𝑒𝑛 𝐶ℎ𝑎𝑟𝑒𝑠𝑡 - 𝑆𝑜𝑓𝑡𝑤𝑎𝑟𝑒 𝐸𝑛𝑔𝑖𝑛𝑒𝑒𝑟');
    assert.equal(await social(), 'Ben Charest - Software Engineer');
    await page.locator('[data-route=work]').click();
    await page.waitForSelector('main.work');
    assert.equal(await page.title(), '𝐵𝑒𝑛 𝐶ℎ𝑎𝑟𝑒𝑠𝑡 - 𝑊𝑜𝑟𝑘');
    assert.equal(await social(), 'Ben Charest - Work');
    await page.goBack();
    await page.waitForSelector('main.home h1');
    assert.equal(await page.title(), '𝐵𝑒𝑛 𝐶ℎ𝑎𝑟𝑒𝑠𝑡 - 𝑆𝑜𝑓𝑡𝑤𝑎𝑟𝑒 𝐸𝑛𝑔𝑖𝑛𝑒𝑒𝑟');
  } finally {
    await page.close();
  }
}

// A missing mask must not hide a heading or bypass the wait for its page's fonts.
async function checkInitialReveal() {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  const font = Promise.withResolvers();
  await page.route('**/assets/crackle-mask.*.png', route => route.abort());
  await page.route('**/assets/newsreader-english-standard-normal.*.woff2', async route => {
    await font.promise;
    await route.continue();
  });
  try {
    await page.goto(new URL('/about/', origin).href, { waitUntil: 'domcontentloaded' });
    const heading = page.locator('main h1');
    const rail = page.locator('.rail');
    assert.equal(await heading.isVisible(), false);
    assert.equal(await rail.isVisible(), false);
    font.resolve();
    await heading.waitFor({ state: 'visible' });
    assert.equal(await rail.isVisible(), true);
    const mask = await heading.evaluate(el => getComputedStyle(el).maskImage);
    assert.match(mask, /letterpress-mask/);
    assert.doesNotMatch(mask, /crackle-mask/);
    assert.equal(await page.evaluate(() => document.fonts.check('1em Newsreader')), true);
    assert.equal(await heading.evaluate(el => el.getAnimations().length), 0);
  } finally {
    font.resolve();
    await page.close();
  }
}

// Resolving a delayed mask must not change a visible heading. The next
// page should immediately use the decoded masks, including on Back.
async function checkLateMask(layer) {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  const held = Promise.withResolvers();
  await page.route('**/assets/' + layer + '-mask.*.png', async route => {
    await held.promise;
    await route.continue();
  });
  const ink = () => page.locator('main h1').evaluate(el => getComputedStyle(el).maskImage);
  try {
    await page.goto(new URL('/blog/', origin).href, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('main.blog h1');
    const before = await ink();
    if (layer === 'letterpress') assert.equal(before, 'none');
    else assert.match(before, /letterpress-mask/);
    assert.doesNotMatch(before, /crackle-mask/);
    held.resolve();
    await page.waitForLoadState();
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    assert.equal(await ink(), before);
    await page.locator('[data-route=about]').click();
    await page.waitForSelector('main.about h1');
    assert.match(await ink(), /letterpress-mask.*crackle-mask/);
    await page.goBack();
    await page.waitForSelector('main.blog h1');
    assert.match(await ink(), /letterpress-mask.*crackle-mask/);
  } finally {
    held.resolve();
    await page.close();
  }
}

// Even after window.load, speculative fonts must wait for texture decoding.
async function checkFontWarming() {
  const page = await browser.newPage();
  await page.addInitScript(() => {
    const hold = new Promise(resolve => { window.finishDecode = resolve; });
    const decode = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = async function () {
      await decode.call(this);
      await hold;
    };
  });
  try {
    const warmed = page.waitForRequest('**/assets/newsreader-english-standard-normal.*.woff2');
    await page.goto(origin);
    assert.equal(await page.locator('.ben').isVisible(), false);
    assert.equal(await page.evaluate(() => document.fonts.status), 'loaded');
    await page.evaluate(() => window.finishDecode());
    await warmed;
    assert.equal(await page.locator('.ben').isVisible(), true);
  } finally {
    await page.close();
  }
}

async function checkLateFonts() {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
  const fonts = Promise.withResolvers();
  await page.route('**/assets/*.woff2', async route => {
    await fonts.promise;
    await route.continue();
  });
  const layout = () => page.evaluate(() => ['.rail a', '.work h2', '.work p'].map(selector => {
    const element = document.querySelector(selector);
    const { top, width, height } = element.getBoundingClientRect();
    return [getComputedStyle(element).fontFamily, top, width, height];
  }));
  try {
    await page.goto(new URL('/work/', origin).href, { waitUntil: 'domcontentloaded' });
    await page.locator('.work h1').waitFor({ timeout: 1500 });
    const before = await layout();
    assert.doesNotMatch(JSON.stringify(before), /Newsreader|JetBrains Mono|Archivo Black/);
    assert.match(before[2][0], /Portfolio Georgia/);
    fonts.resolve();
    await page.waitForLoadState();
    await page.evaluate(() => document.fonts.ready);
    assert.deepEqual(await layout(), before, 'No late font swap after the deadline');
    await page.locator('[data-route=about]').click();
    await page.waitForSelector('.about p');
    assert.match(await page.locator('.about p').first().evaluate(el => getComputedStyle(el).fontFamily), /Newsreader/);
  } finally {
    fonts.resolve();
    await page.close();
  }
}

async function checkBlogTitleFont() {
  const page = await browser.newPage();
  try {
    await page.goto(new URL('/blog/', origin).href);
    await page.waitForSelector('.blog a.title');
    await page.evaluate(() => document.fonts.ready);
    const files = await page.evaluate(() => performance.getEntriesByType('resource')
      .filter(entry => entry.name.includes('/newsreader-') && entry.startTime < performance.getEntriesByType('navigation')[0].loadEventStart)
      .map(entry => entry.name.split('/').pop().split('.')[0]));
    assert.deepEqual(files, ['newsreader-english-medium']);
    assert.match(await page.locator('.blog a.title').first().evaluate(el => getComputedStyle(el).fontFamily),
      /Newsreader Medium/);
  } finally {
    await page.close();
  }
}

// Check what the browser actually selects, including the weight split.
async function checkNewsreaderSubsets() {
  const page = await browser.newPage();
  const files = [];
  page.on('request', request => {
    const file = new URL(request.url()).pathname.split('/').pop();
    if (file.startsWith('newsreader-')) files.push(file.split('.')[0]);
  });
  try {
    await page.goto(new URL('/about/', origin).href);
    await page.evaluate(() => document.fonts.ready);
    assert.deepEqual(files.sort(), ['newsreader-english-standard-italic', 'newsreader-english-standard-normal']);
    const load = (style, text) => page.evaluate(async ([style, text]) =>
      (await document.fonts.load(style + ' 20px Newsreader', text)).length, [style, text]);
    assert.equal(await load('400', 'It’s 2026 — hello!'), 1);
    assert.equal(await load('italic', 'hello'), 1);
    assert.equal(files.length, 2);
    assert.equal(await load('500', 'Hello'), 1);
    assert.equal(files.at(-1), 'newsreader-english-variable');
    assert.equal(await load('400', 'café'), 2);
    assert.equal(files.at(-1), 'newsreader-latin-standard-normal');
    assert.equal(await load('600', 'café'), 2);
    assert.equal(await load('italic', 'café'), 2);
    assert.equal(files.at(-1), 'newsreader-latin-standard-italic');
  } finally {
    await page.close();
  }
}

// Hold a texture past the reveal deadline and keep the index pending
// through the first tap. The late texture must not restart the entrance.
async function checkColdBlog(width) {
  const mobile = width < 1024;
  const page = await browser.newPage({ viewport: { width, height: 844 }, isMobile: mobile, hasTouch: mobile });
  page.setDefaultTimeout(5000);
  const texture = Promise.withResolvers();
  const index = Promise.withResolvers();
  let loads = 0;
  await page.route('**/assets/grain-dark.*.png', async route => {
    await texture.promise;
    await route.continue();
  });
  await page.route('**/blog/', async route => {
    if (++loads === 1) await index.promise;
    await route.continue();
  });
  const fonts = [];
  page.on('request', request => {
    if (request.resourceType() === 'font') fonts.push(new URL(request.url()).pathname);
  });
  try {
    const started = page.waitForRequest('**/blog/');
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await started;
    assert.equal(await page.evaluate(() => document.readyState), 'interactive');
    assert.deepEqual(fonts.filter(url => /newsreader|jetbrains/.test(url)), [],
      'Home leaves the text faces until its own textures have loaded');
    const link = page.locator('[data-route=blog]');
    assert.equal(await link.isVisible(), false);
    assert.equal(await page.locator('.ben').isVisible(), false);
    await link.waitFor({ state: 'visible', timeout: 1200 });
    assert.equal(await page.locator('.ben').isVisible(), true);
    if (mobile) await link.tap();
    else await link.click();
    await page.waitForSelector('#page[aria-busy=true] main.blog h1');
    assert.equal(await page.locator('.blog .state .status').textContent(), 'Loading');
    assert.equal(new URL(page.url()).pathname, '/blog/');
    assert.equal(await page.locator('[aria-current=page]').getAttribute('data-route'), 'blog');
    const heading = await page.locator('main.blog h1').elementHandle();
    // Measure layout independently of the in-flight rise.
    const top = await heading.evaluate(el => el.offsetTop);
    texture.resolve();
    index.resolve();
    await page.waitForSelector('.blog .title');
    assert.equal(await heading.evaluate(el => el.isConnected), true, 'Fill the list without restarting the heading');
    if (await page.locator('.blog li').count() === 1 &&
        await page.locator('.blog .title[href="/post/letting-agents-write-code/"]').count()) {
      await page.evaluate(() => document.fonts.ready);
      const finalTop = await heading.evaluate(el => el.offsetTop);
      assert.ok(Math.abs(top - finalTop) < 1, `Blog heading jumped from ${top} to ${finalTop} at ${width}px`);
    }
    assert.equal(await page.locator('#page[aria-busy]').count(), 0);
    assert.equal(loads, 1);
    await page.goBack();
    await page.waitForSelector('main.home .ben');
  } finally {
    texture.resolve();
    index.resolve();
    await page.close();
  }
}

// A slow index must not hijack a later tap, even after resizing and scrolling.
async function checkMobileScroll() {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  page.setDefaultTimeout(5000);
  const held = Promise.withResolvers();
  await page.route('**/blog/', async route => {
    await held.promise;
    await route.continue();
  });
  try {
    await page.goto(origin);
    await page.evaluate(() => document.fonts.ready);
    await page.locator('[data-route=blog]').tap();
    await page.waitForSelector('#page[aria-busy=true]', { state: 'attached' });
    await page.setViewportSize({ width: 320, height: 568 });
    const tap = key => page.locator(`[data-route=${key}]`).tap();
    await tap('work');
    const work = page.locator('main.work');
    await work.waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator('main').count(), 1);
    await page.waitForSelector('.scroll-cue.visible');
    // Stop with the last item visible and part of the bottom padding still offscreen.
    const offset = await work.evaluate(el => {
      el.scrollTop = el.scrollHeight - el.clientHeight - 24;
      return el.scrollTop;
    });
    assert.ok(offset > 0, 'Work should scroll on a small phone');
    await page.waitForSelector('.scroll-cue.visible', { state: 'detached' });
    const response = page.waitForResponse('**/blog/');
    held.resolve();
    await (await response).finished();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(new URL(page.url()).pathname, '/work/');
    assert.equal(await page.locator('[aria-current=page]').getAttribute('data-route'), 'work');
    assert.equal(await work.evaluate(el => el.scrollTop), offset);
    assert.equal(await page.locator('#page[aria-busy]').count(), 0);

    await tap('socials');
    await tap('work');
    assert.equal(await work.evaluate(el => el.scrollTop), 0, 'A fresh visit starts at the top');
    await page.goBack();
    await page.waitForSelector('main.socials');
    await page.goBack();
    await work.waitFor();
    assert.equal(await work.evaluate(el => el.scrollTop), offset, 'Back restores the previous visit');
    assert.equal(await work.evaluate(el => el.getAnimations({ subtree: true }).length), 0,
      'Back keeps the restored text still');
    await page.goForward();
    await page.waitForSelector('main.socials');
    await page.goForward();
    assert.equal(await work.evaluate(el => el.scrollTop), 0);
    assert.equal(await page.locator('.rail-dot').count(), 1);
  } finally {
    held.resolve();
    await page.close();
  }
}

try {
  for (const width of [1366, 390]) {
    if (replay) {
      const recordings = new Map();
      await journey(width, false, recordings);
      for (const delay of [0, 1250]) await journey(width, false, recordings, delay);
      continue;
    }
    const measurements = [];
    for (let i = 0; i < runs; i++) measurements.push(await journey(width, !baseline && i === 0));
    console.table(measurements);
    if (!baseline) {
      await checkMotion(width);
      await checkColdBlog(width);
    }
  }
  if (!baseline && !replay) {
    await checkTabTitles();
    await checkInitialReveal();
    await checkLateMask('crackle');
    await checkLateMask('letterpress');
    await checkFontWarming();
    await checkLateFonts();
    await checkBlogTitleFont();
    await checkNewsreaderSubsets();
    await checkPrefetch();
    await checkMobileScroll();
  }
} finally {
  await browser.close();
}
