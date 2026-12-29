# Biking in pictures

The [full measurements](photo-performance.csv) cover the same 40 photos throughout. Each phase includes all earlier changes, starting at `31ce60f`. Read adjacent rows for each before and after comparison.

| Phase | Phone cold MB | Phone repeat MB | iPhone blank slots | iPhone next photo p50 / p90 ms | Tablet cold MB | Firefox cold MB |
|---|---:|---:|---:|---:|---:|---:|
| Original | 10.805 | 10.805 | 38 | 57.5 / 282 | 10.805 | 10.805 |
| 1. Responsive WebP | 5.482 | 5.482 | 7 | 567 / 716 | 4.219 | 2.939 |
| 2. Versioned browser caching | 5.482 | 0 | 8.5 | 568.5 / 726 | 4.219 | 2.939 |
| 3. Preloading | 5.482 | 0 | 0 | 8 / 9 | 4.219 | 2.939 |
| 4. Inline previews | 5.482 | 0 | 0 | 2 / 9 | 4.219 | 2.939 |
| 5. AVIF with WebP fallback | 2.835 | 0 | 0 | 7.5 / 9 | 2.187 | 1.526 |

Phase 1 exposed a viewer regression. Loading the next article thumbnail no longer warmed the full-size file. Phase 3 began decoding the next two full-size photos in the direction of travel. It also moved article loading ahead of the scroll position. Phase 5 lets the leading image finish before adding extra lookahead. The original full-size WebPs remain in the viewer.

## Slow connection

At 3 Mbps and 150 ms, fast scrolling exposed 36 empty slots per phone in phase 3. Phase 4 supplied previews for all 36, adding 2,190 bytes of gzipped HTML. These previews are tiny, softly upscaled versions of each photo. They fill space while the sharper file downloads. Phase 5 still had 33 pending photos on Pixel and 35 on iPhone at first visibility, with zero empty slots. Mean time from navigation until all 40 decoded fell from 18.57 to 10.41 seconds on Pixel and from 18.82 to 10.29 seconds on iPhone between phases 4 and 5.

## Test setup

| Profile | Viewport | DPR | Photo Mbps | Added delay |
|---|---|---:|---:|---:|
| Pixel 7, Chromium | 412 × 839 | 2.625 | 10 | 85 ms |
| iPhone 13, WebKit | 390 × 664 | 3 | 10 | 85 ms |
| iPad Mini, WebKit | 768 × 1024 | 2 | 20 | 50 ms |
| Desktop, Firefox | 1366 × 768 | 1 | 30 | 35 ms |

- Tests ran in hidden browsers on a Mac using simulated device profiles. CPU speed was native. The local server used the published article in a test database and the production cache-header function. Only photo responses shared a paced connection. Real CDN latency, mobile hardware and radio changes can affect results.
- Each profile ran twice per phase. Cold and repeat counts are arithmetic means of image response bodies in decimal MB, excluding HTML and viewer traffic. Repeat visits used a second navigation with the same browser cache. Versioned photos expire after one hour and can remain in a visitor's cache after publication changes.
- After the first photo decoded and a one-second pause, the reader scrolled top to bottom in eight seconds. Each photo was checked once on entering the viewport. A blank means an incomplete image without a background preview. All runs reached 40 unique photos with no horizontal reader overflow. A separate run with AVIF declared unsupported loaded exactly 40 WebPs on each profile.
- Each viewer run used a separate cold origin. After opening photo one, the test waited for full resolution and 700 ms, then advanced ten times, at least 350 ms apart. Median and nearest-rank p90 pool 20 intervals from Next to full-size image decode, excluding the initial opening and display refresh. Small differences of a few milliseconds are noisy. The Firefox median was essentially flat at 28.5 to 29.5 ms.
- A separate touch test followed the blog link, opened a photo, swiped both ways, checked wraparound with the arrow keys and closed with Escape.
