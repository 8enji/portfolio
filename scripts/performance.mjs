import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { serveBuild } from './performance-site.mjs';

const output = 'dist/performance';
const paths = ['/', '/about/', '/work/', '/blog/'];
const speeds = [0.8, 1.6, 3, 10];
const runs = Number(process.env.RUNS ?? 3);
assert.ok(Number.isInteger(runs) && runs > 0 && runs % 2 === 1, 'Use an odd number of runs for the median');
rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });

function observePaints() {
  const metrics = window.metrics = { lcp: 0, cls: 0 };
  new PerformanceObserver(list => {
    metrics.lcp = list.getEntries().at(-1).startTime;
  }).observe({ type: 'largest-contentful-paint', buffered: true });

  // CLS is the largest burst of shifts over at most five seconds.
  let start, last, score;
  new PerformanceObserver(list => {
    for (const { startTime, value, hadRecentInput } of list.getEntries()) {
      if (hadRecentInput) continue;
      if (last === undefined || startTime - last >= 1000 || startTime - start >= 5000) {
        start = startTime;
        score = 0;
      }
      last = startTime;
      score += value;
      metrics.cls = Math.max(metrics.cls, score);
    }
  }).observe({ type: 'layout-shift', buffered: true });
}

async function visit(browser, origin, path, width, speed) {
  const mobile = width === 390;
  const page = await browser.newPage({ viewport: { width, height: 844 }, isMobile: mobile, hasTouch: mobile });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('requestfailed', r => errors.push(r.url() + ' ' + r.failure().errorText));
  page.on('response', r => { if (r.status() >= 400) errors.push(r.url() + ' ' + r.status()); });
  page.on('request', r => {
    if (r.url().includes('/_vercel/')) errors.push('Unexpected local telemetry: ' + r.url());
  });
  try {
    if (speed) {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false, latency: 100, downloadThroughput: speed * 125000, uploadThroughput: 500000,
      });
      await page.addInitScript(observePaints);
    }
    await page.goto(origin + path, { waitUntil: 'networkidle' });
    await page.waitForSelector('html:not(.preparing) main h1');
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => Promise.all(document.getAnimations()
      .filter(a => Number.isFinite(a.effect.getComputedTiming().endTime)).map(a => a.finished.catch(() => {}))));
    assert.deepEqual(errors, [], path + ' browser errors: ' + errors.join(', '));
    if (!speed) return await page.screenshot({ animations: 'disabled' });

    await page.waitForFunction(() => window.metrics.lcp > 0, null, { timeout: 5000 });
    return await page.evaluate(() => {
      const resources = performance.getEntriesByType('resource');
      const bytes = entries => entries.reduce((n, e) => n + e.encodedBodySize, 0);
      const fonts = resources.filter(e => /\.(woff2?|otf|ttf)$/.test(e.name));
      return {
        fcp: Math.round(performance.getEntriesByName('first-contentful-paint')[0].startTime),
        lcp: Math.round(window.metrics.lcp), cls: window.metrics.cls,
        fonts: bytes(fonts), total: bytes([...performance.getEntriesByType('navigation'), ...resources]),
        assets: resources.filter(e => e.name.includes('/assets/'))
          .map(e => ({ path: new URL(e.name).pathname, bytes: e.encodedBodySize })),
      };
    });
  } finally {
    await page.close();
  }
}

function median(rows) {
  return Object.fromEntries(['fcp', 'lcp', 'cls', 'fonts', 'total'].map(key => {
    const sorted = rows.map(row => row[key]).sort((a, b) => a - b);
    return [key, sorted[Math.floor(sorted.length / 2)]];
  }));
}

async function measure(browser, sites) {
  const results = [];
  for (const speed of speeds) {
    for (const path of paths) {
      const samples = [];
      for (let run = 0; run < runs; run++) {
        samples.push(await Promise.all(sites.map(site => visit(browser, site.origin, path, 390, speed))));
      }
      const [before, after] = sites.map((_, i) => median(samples.map(pair => pair[i])));
      results.push({ path, speed, before, after, samples });
      console.log(speed, path, before, after);
      writeFileSync(output + '/metrics.json', JSON.stringify(results, null, 2));
    }
  }
  return results;
}

// Exercise the production origin without sending any test traffic to Vercel.
async function checkTelemetry(browser, site) {
  const { SITE } = await import('../src/server/shell.mjs');
  const scripts = ['/_vercel/insights/script.js', '/_vercel/speed-insights/script.js'];
  for (const host of [SITE.url, 'https://preview.example.test']) {
    const page = await browser.newPage();
    const requests = [];
    await page.route('**/*', async route => {
      const { pathname } = new URL(route.request().url());
      if (pathname.startsWith('/_vercel/')) {
        requests.push(pathname);
        return route.fulfill({ contentType: 'text/javascript', body: `
          (window.telemetryLoads ??= []).push(document.readyState === 'complete'
            && !document.documentElement.classList.contains('preparing'));
        ` });
      }
      await route.fulfill({ response: await route.fetch({ url: site.origin + pathname }) });
    });
    await page.goto(host, { waitUntil: 'networkidle' });
    await page.locator('[data-route=about]').click();
    await page.waitForSelector('main.about');
    await page.evaluate(() => document.fonts.ready);
    await page.unrouteAll({ behavior: 'wait' });
    assert.deepEqual(requests.sort(), host === SITE.url ? scripts : []);
    assert.deepEqual(await page.evaluate(() => window.telemetryLoads ?? []), host === SITE.url ? [true, true] : []);
    await page.close();
  }
}

// Decode PNGs in Chromium so comparison needs no image libraries.
async function compare(page, images) {
  if (images[0].equals(images[1])) return { changed: 0 };
  return page.evaluate(async sources => {
    const [a, b] = await Promise.all(sources.map(async src => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + src;
      await image.decode();
      return image;
    }));
    const canvas = document.createElement('canvas');
    canvas.width = a.width;
    canvas.height = a.height;
    const ctx = canvas.getContext('2d');
    function pixels(image) {
      ctx.drawImage(image, 0, 0);
      return ctx.getImageData(0, 0, a.width, a.height);
    }
    const before = pixels(a).data;
    const diff = pixels(b);
    let changed = 0;
    for (let i = 0; i < before.length; i += 4) {
      if ([0, 1, 2].some(c => Math.abs(before[i + c] - diff.data[i + c]) > 16)) {
        diff.data.set([255, 0, 180, 255], i);
        changed++;
      }
    }
    ctx.putImageData(diff, 0, 0);
    return { changed, png: canvas.toDataURL().split(',')[1] };
  }, images.map(image => image.toString('base64')));
}

async function visuals(browser, sites) {
  const canvas = await browser.newPage();
  const rows = [];
  for (const width of [390, 1366]) {
    for (const path of [...paths, '/socials/', '/post/example/']) {
      const images = await Promise.all(sites.map(site => visit(browser, site.origin, path, width)));
      const name = output + '/' + width + '-' + (path.split('/')[1] || 'home');
      writeFileSync(name + '-before.png', images[0]);
      writeFileSync(name + '-after.png', images[1]);
      const { changed, png } = await compare(canvas, images);
      if (changed) writeFileSync(name + '-diff.png', Buffer.from(png, 'base64'));
      rows.push({ width, path, changed });
    }
  }
  await canvas.close();
  console.table(rows);
  return rows;
}

function report(results, screenshots) {
  const failures = [];
  const lines = [
    '## Cold-cache mobile performance',
    'Reference → candidate, median of ' + runs + ' runs per build. 100 ms latency. Times in ms, sizes in KiB.',
    '', '| Mbps | Route | FCP | LCP | CLS | Fonts | Total |', '|---|---|---|---|---|---|---|',
  ];
  for (const { speed, path, before, after } of results) {
    const limits = {
      fcp: Math.max(150, before.fcp * 0.2), lcp: Math.max(150, before.lcp * 0.2),
      cls: 0.02, fonts: 4096, total: 8192,
    };
    const cells = Object.keys(limits).map(key => {
      const format = value => {
        if (key === 'cls') return value.toFixed(3);
        if (key === 'fonts' || key === 'total') return (value / 1024).toFixed(1);
        return value;
      };
      const value = format(before[key]) + ' → ' + format(after[key]);
      if (after[key] - before[key] <= limits[key]) return value;
      failures.push(speed + ' Mbps ' + path + ' ' + key + ' ' + value);
      return '**' + value + '**';
    });
    lines.push('| ' + [speed, path, ...cells].join(' | ') + ' |');
  }
  const changed = screenshots.filter(row => row.changed);
  lines.push('', '## Desktop and mobile screenshots', '',
    changed.length + ' of ' + screenshots.length + ' comparisons changed. See the performance artifact for images.');
  for (const row of changed) {
    const message = row.width + 'px ' + row.path + ' changed by ' + row.changed + ' pixels';
    lines.push('- ' + message);
    console.warn('::warning::' + message);
  }
  for (const failure of failures) console.error('::error::' + failure);
  if (failures.length) process.exitCode = 1;
  const summary = lines.join('\n') + '\n';
  writeFileSync(output + '/summary.md', summary);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
}

const sites = [];
const browser = await chromium.launch({ channel: 'chromium' });
try {
  sites.push(await serveBuild('dist/reference'));
  sites.push(await serveBuild('.'));
  await checkTelemetry(browser, sites[1]);
  const screenshots = await visuals(browser, sites);
  report(await measure(browser, sites), screenshots);
} finally {
  sites.forEach(site => site.close());
  await browser.close();
}
