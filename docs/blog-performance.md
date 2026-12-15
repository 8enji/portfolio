# Blog navigation measurements

## Prefetching and short-lived reuse

Compared `149eb7f` with the in-tab cache using `npm run test:blog -- --from-home`
and `--baseline` on the older build. Both Node 24 builds used the same isolated
Postgres 17 database with two synthetic posts and two diagrams per post.
The table shows median click-to-visible times over five fresh Chromium contexts
per viewport, with 100 ms latency, 10 Mbps down and 4 Mbps up.

| Transition | 1366 × 844 before | After | 390 × 844 before | After |
| --- | ---: | ---: | ---: | ---: |
| Home to Blog | 131 ms | 62 ms | 132 ms | 30 ms |
| Open first article | 134 ms | 32 ms | 134 ms | 16 ms |
| Back arrow to index | 131 ms | 13 ms | 132 ms | 15 ms |

The script waits 500 ms on Home before clicking Blog. Both versions loaded
one document. Prefetching moved the list and first article requests ahead of
the clicks, and returning to the list reused the original response. Faster
taps can still wait for an outstanding request. These local measurements
exclude production cold starts and don't predict direct-link load times.

## Earlier comparison of server-rendered documents and fragments

Compared `8c4f1bd` with the optimized build on one machine. Both ran the
production Node 24 bundle against the same isolated Postgres 17 database.
The only published post was a copy of the public “Letting agents write code”
article, including both illustrations. No production writes or deployments
were involved.

### Results

Medians across five fresh Chromium contexts per build and viewport. Each run
opened the index, followed the first title and used the article's back arrow.
The [browser script](../scripts/blog-browser.mjs) applied 100 ms latency,
10 Mbps down and 4 Mbps up. Times measure first contentful paint on entry
and the first frame after the destination title enters the viewport on clicks.

| Metric | 1366 × 844 before | After | 390 × 844 before | After |
| --- | ---: | ---: | ---: | ---: |
| Index first contentful paint | 332 ms | 260 ms | 348 ms | 260 ms |
| Open article | 258 ms | 145 ms | 262 ms | 148 ms |
| Back arrow to index | 241 ms | 143 ms | 246 ms | 131 ms |
| Document requests | 3 | 1 | 3 | 1 |
| All requests through return | 43 | 19 | 44 | 19 |

The second and third navigation responses totaled 112,226 bytes before and
13,601 bytes after, without HTTP compression. The two diagrams started over
2,200 px down the desktop page and over 3,000 px down on mobile. They now
load as the reader approaches them. Scrolling to both and decoding the
appropriate variant is checked separately from the timed journey.

A separate loopback HTTP check with no throttling timed 30 sequential
full article responses after warm-up. Median time including body consumption
fell from 6.64 to 0.85 ms. Postgres query logs and reader tests showed five
queries on a cold article before and three after. Both versions check the
publication generation once on every warm read. The full graph remains
available through the JSON API.

### Reproducing the comparison

Follow [the browser check instructions](../README.md#blog-navigation-and-measurements)
with the two builds on different local ports. Use the same database for both
and keep it unchanged during the runs. Browser caches start empty for each
journey. Server and database processes stay alive between runs.

The public site also reproduced the three-document journey in six initial
checks. Live timings vary with the network, Vercel instance reuse and Neon
wake-up time. The table measures local builds and cannot establish deployed
latency. WebKit touch and keyboard navigation passed at both sizes. Playwright
WebKit mouse coordinates fell outside the viewport on this host on both
builds, so mouse checks used Chromium and the built-in browser.
