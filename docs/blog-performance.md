# Blog navigation measurements

## Production investigation at `17c0a89`

The long pauses occur when a click catches a prefetch still waiting for the
server. In `navigation.js`, Home starts fetching the list on window load.
Showing the list starts fetching the first article. Each click awaits its
own response before changing the URL and displayed content. An early click
can therefore encounter a separate wait on each leg. Going back reuses the
list already in the tab.

### Production evidence

Vercel reported the following invocations for `/blog/` and
`/post/letting-agents-write-code/` on the [production deployment](https://vercel.com/8enjis-projects/portfolio/ADyWpXQRtUzgDAozZmSvQ3MxvXBi)
from 05:50 to 05:54 UTC on December 15, 2026. The sample includes deployment
checks and automated journeys. It cannot establish the typical cold-start rate.

| Vercel start type | Requests | Median time to first byte | Range | Over 900 ms |
| --- | ---: | ---: | ---: | ---: |
| Cold | 8 | 1,231 ms | 1,033–1,415 ms | 8 |
| Hot | 44 | 52 ms | 37–1,047 ms | 1 |
| Prewarmed | 1 | 283 ms | 283 ms | 0 |

All eight cold requests ran in `iad1`. Vercel measured 610–799 ms of
cold-start time. During the desktop check starting at 05:50:41 UTC, the
index and article both hit cold functions (1,123 and 1,415 ms to first byte).
The browser measured 813 and 930 ms from click to visible title. A subsequent
mobile run hit hot functions (45 and 202 ms) and took 47 and 32 ms respectively.
Both journeys loaded one HTML document.

The first-byte time includes more than startup. Every new function has an
empty process cache and must connect to Postgres. A cold content read checks
the generation, reads the content and checks the generation again. An uncached
article also renders Markdown. The logs don't separate these costs. One hot
request took 1,047 ms, so startup alone cannot account for every spike.
There is no direct evidence here of a Neon wake-up.

The roughly five seconds of extra function duration occur after the response.
`src/lib/content/pool.ts` configures a 5,000 ms idle timeout and attaches
the pool to Vercel. The installed adapter schedules background work through
`waitUntil` for this timeout plus a 100 ms margin. For example, the desktop
live trace at 05:53:40 UTC returned the list to the browser in 140 ms, while
the matching invocation logged 55 ms to first byte and 5,145 ms total.

### Reproduction

Run the browser check with Node 24 and the Chromium installation from the
[development guide](development.md#blog-navigation-and-measurements).

```sh
export BLOG_ORIGIN=https://www.bencharest.com LATENCY_MS=0
RUNS=1 npm run test:blog -- --from-home --trace
npm run test:blog -- --replay
```

The trace records milliseconds from fetch start to click (`lead`), from
fetch start to first byte (`firstByte`), body transfer time (`transfer`),
response time left at click (`remaining`) and click to visible title
(`visible`). Match `requestId` with Vercel function invocations. A repeated
ID for the return trip refers to the original fetch. Opening a new browser
context clears the tab cache but cannot force a cold Vercel function.

Replay records the two public JSON responses in memory per viewport, then
serves identical data through Playwright with 0 and 1,250 ms of added delay.
Only the fragment timing is simulated. The homepage and assets still load
from the chosen origin. The script waits 500 ms on Home before clicking.

| Click to visible title | Desktop immediate | Desktop delayed | Mobile immediate | Mobile delayed |
| --- | ---: | ---: | ---: | ---: |
| Home to Blog | 60 ms | 729 ms | 31 ms | 713 ms |
| Open first article | 45 ms | 698 ms | 47 ms | 664 ms |
| Return to Blog | 14 ms | 14 ms | 14 ms | 14 ms |

For the delayed desktop list, the request started 556 ms before the click
and finished 699 ms after it. The title appeared another 30 ms later.
This reproduces the visible pause even with a warm server.

### Recommendation at the time of the investigation

See [the CDN rollout](content-database.md#blog-cdn) for the resulting implementation. Separate connection, query and render timings would help explain the remaining outlier.
To remove the wait for visitors even when the function is cold, evaluate
caching published list and article responses at the edge. Separate HTML and
JSON cache keys, preserve pagination, and invalidate on publication, rename,
unpublish and archive. Test invalidation from the CLI writer as well as the
server. Existing `no-store` responses and the database check on every request
protect publication freshness. A shared cache without invalidation would
change that guarantee for new visitors.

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

Follow [the browser check instructions](development.md#blog-navigation-and-measurements)
with the two builds on different local ports. Use the same database for both
and keep it unchanged during the runs. Browser caches start empty for each
journey. Server and database processes stay alive between runs.

The public site also reproduced the three-document journey in six initial
checks. Live timings vary with the network, Vercel instance reuse and Neon
wake-up time. The table measures local builds and cannot establish deployed
latency. WebKit touch and keyboard navigation passed at both sizes. Playwright
WebKit mouse coordinates fell outside the viewport on this host on both
builds, so mouse checks used Chromium and the built-in browser.
