# Blog CDN feasibility

**Verdict** — Cache hits work with the deployed site's navigation protocol. Use this
for content that can tolerate a brief delay after removal. A Postgres commit and
a CDN purge cannot give us atomic, immediate unpublishing.

## What ran

On December 14, 2026 (Pacific time), a temporary Vercel preview used the real
router, renderer, navigation, rewrites and a reader with 21 synthetic posts.
Each origin response got a random render ID. No credentials or database
connections were needed by the fixture. A separate disposable local Postgres 17
database exercised the actual publishing repository.

- All six variants (index, page 2 and article, each as HTML and JSON) had
  different render IDs. Repeat reads returned the same ID and a Vercel cache
  hit. Desktop and mobile Chromium each fetched the list and article from the
  CDN, then reused the list from the tab. The existing `fetch` option
  `cache: 'no-store'` worked with the CDN.
- Redirects, 404s, a simulated 503, the JSON content API and sitemap kept
  `no-store` and produced a new ID on every request.
- Ten warm reads per JSON URL over a reused connection through San Francisco
  took a median **25 ms for the list** and **29 ms for the article**, including
  body consumption. These are HTTP timings for the fixture. They cannot predict
  production hit rate, first-visit latency, or click-to-paint times.
- A preview-only [tag deletion](https://vercel.com/docs/caching/cdn-cache/purge)
  refreshed all six variants. The first full sweep after deletion reported
  `REVALIDATED` and fresh render IDs, then `HIT` on repeat.
- A second experiment polled the publication generation from another connection
  after each local repository mutation. Only a changed generation triggered a
  [foreground deletion](https://vercel.com/docs/rest-api/edge-cache/dangerously-delete-by-tag)
  of the unique preview tag. The preview always served synthetic content.
  Comparing render IDs tested eviction independently from local visibility.
  Draft creation, draft rename and a rejected version conflict left the generation
  unchanged. Publish, published rename, archive, restore and unpublish each
  advanced it and led to new preview render IDs. The old local slug redirected
  after the rename. The new local slug returned 404, 200 and 404 on archive,
  restore and unpublish, respectively.
- In a rapid sequence of writes, the first read after deleting the tag sometimes
  still returned the old ID. After an archive, the local article was already a
  404 and the preview still hit the prior ID. A probe **319 ms later** returned
  a new ID. This is one observation from one region, not an upper bound.
  Two consecutive requests can also both revalidate before hits resume.
- The Vercel API rate-limited the burst of tag deletions. The CLI reported
  an 81-second retry delay on restore. The worker must handle pending
  purges independently of the database transaction.

The temporary preview was removed. Production remained on `17c0a89`.

## Proposed rollout

1. Apply [CDN-specific headers](https://vercel.com/docs/caching/cdn-cache)
   only in the Vercel adapter and only for public, successful blog HTML and
   navigation responses. Keep `Vary: Accept`, the page query, browser
   revalidation and current API/figure/error protections. The spike used a
   five-minute TTL without stale-while-revalidate. A miss still pays the
   original latency. Warm the index and latest article in both formats after
   a deploy or purge, then measure hits on real traffic.
2. Start with one tag for all blog views. Have the existing generation bump
   enqueue durable work in the same database transaction as publication.
   Delete the tag after commit, from a worker that handles CLI writes and
   imports too. Coalesce repeated changes, retry on failure, and record the
   last successfully processed generation. Never retry a committed content
   mutation just because the purge failed. The current generation is global,
   so filter by blog changes if unrelated writes become frequent.
3. Verify removals and old aliases, including races with responses that
   started before the change. Plan a delayed second deletion for late fills.
   Alert on pending work and test a failed purge. A failed purge can leave
   old content accessible for the TTL. Existing tabs also retain recent
   responses for up to 30 seconds. If immediate removal is required, keep
   origin checks on sensitive content. Leave the feature disabled by default
   until the allowed freshness window is agreed.
4. To roll back, disable new cache writes and delete the environment's tag.
   Changing headers alone won't evict prior hits.

## Repeat the preview experiment

From the repository root with dependencies and Chromium installed, run
`node scripts/blog-cdn/stage.mjs`. It prints a temporary path and a unique
tag. Review the staged files, deploy only that directory to a preview, then
run `node scripts/blog-cdn/check.mjs <preview-url>`. The check is read-only.

Submit the generated tag in the REST deletion request with an explicit
`target` of `preview` and the preview's project ID. Run the same check with
`--after-delete` to assert immediate revalidation on all eight first reads.
The current fixture includes desktop and mobile diagrams alongside the six
original HTML and JSON variants and uses the one-hour production lifetime.
This strict check can catch propagation delays. Compare render IDs if it
fails, then run without the flag to check steady-state hits. Remove only
the disposable preview deployment and staging directory when finished.
