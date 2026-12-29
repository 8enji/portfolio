# Shared content database

Garden notes, blog posts, and music reviews use one Postgres publishing layer. Content and validated metadata are stored in immutable revisions. Saving edits never changes the published revision. The `pg` driver, SQL migrations, and repository work on both Neon/Vercel and self-hosted Postgres/Node; no database connection is opened during `npm run build`.

## Setup

Use Node 24 and run `npm ci`. Copy `.env.example` to `.env.local` and replace the placeholders. Environment files are ignored by Git.

For Neon, set `DATABASE_URL` to the pooled connection string and `DATABASE_URL_UNPOOLED` to its direct connection string. Preserve certificate verification; `sslmode=verify-full` explicitly verifies the server's identity. Configure a server-side `DATABASE_URL` secret in Vercel, using separate application and preview databases. Run `npm run db:migrate` against each database before deploying code that needs the new schema. Migrations run explicitly, not during requests or builds.

Vercel rewrites the blog index, posts, figures, sitemap, and content APIs to the Node handler. The NAS uses the same handler. Other pages and assets come from the public allowlist in `dist/public`. Both hosts need access to the template, shared scripts and figure files at runtime.

For local Postgres:

```sh
cp .env.example .env.local
# Replace the example password in both URLs and POSTGRES_PASSWORD.
docker compose --env-file .env.local -f compose.db.yml up -d
npm run db:migrate
npm run dev
```

The local service binds to loopback and persists data in the `garden_postgres` volume. Stopping it with `docker compose --env-file .env.local -f compose.db.yml down` preserves data. Existing database/volume names can stay unchanged when adopting the shared layer.

## Data model and migration

| Table | Responsibility |
| --- | --- |
| `content.entries` | Stable identity and kind, canonical slug, optimistic version, draft/published pointers, dates, recoverable archive state |
| `content.revisions` | Immutable title, desired slug, summary, Markdown body, typed JSONB metadata, tags, full-text search document |
| `content.slugs` | Current and historical slugs, reserved within each content kind |
| `content.links` | Published outgoing links, with destination kind and slug; unresolved links are retained |
| `content.tags` / `content.entry_tags` | Shared topics and published content-to-topic relationships |
| `content.blog_cdn` | Optional singleton tracking pending and delivered blog refreshes and the active worker lease |
| `content.publication_state` | Transactional generation fence for published-read caches across processes |
| `garden.schema_migrations` | Original private migration ledger, retained to preserve applied checksums and locking compatibility |

`001_garden.sql` is unchanged. `002_shared_content.sql` moves the existing tables, backfills every note as `garden_note`, moves maturity into revision metadata, and preserves IDs, revision pointers, timestamps, tags, links, and old URLs. Cross-entry revision pointers remain blocked by composite foreign keys. The migration runner applies files atomically under an advisory lock and detects edited or missing applied migrations by checksum.

An entry's kind is stable. Both the repository and database reject changing it. A note and a post can share the same slug because `(kind, slug)` identifies a URL. Historical URLs stay reserved to the same entry within that kind. Image bytes belong in object storage; revision metadata only stores their URLs.

## Content types

| Kind | Link path | Revision metadata |
| --- | --- | --- |
| `garden_note` | `/garden/[slug]/` | `maturity`: seedling (default), budding, or evergreen |
| `blog_post` | `/post/[slug]/` | Optional `coverImage`, `series`, and `writtenOn` (YYYY-MM-DD) |
| `music_review` | `/reviews/music/[slug]/` | Required `artist` and `album`; optional `rating` (0–10), `artwork`, and `listeningLinks` (`{ label, url }[]`, up to 10) |

Inputs are discriminated TypeScript/Zod unions. Each kind accepts its own fields and rejects unknown metadata. Database constraints also enforce metadata shapes, required fields, and rating bounds. Image URLs accept HTTP(S) or a root-relative path; listening links require HTTP(S).

All metadata is versioned alongside the body: rating, artist, artwork, cover image, and series changes stay private until published. Maturity is independent of publication; a seedling can be public. A post has one publication date: `writtenOn` when set, otherwise the first publication date in Pacific time. The blog index, article, JSON-LD datePublished and API publishedAt all use it, and `writtenOn` also supplies dateCreated and the date in a draft preview. The public update date matches the publication date until the entry is published again.

## Server-only repository

In a script under `scripts/`, import `getContent` from `../src/lib/content/server.js`. The shared pool is lazy, bounded to four connections, reused across requests, and attached to Vercel's connection lifecycle there. Database modules use the local Node-only guard, and the public asset allowlist excludes backend source and credentials. Write methods are available only to server code; HTTP exposes read endpoints.

```ts
import { getContent } from '../src/lib/content/server.js';

const content = getContent();
const review = await content.createEntry({
    kind: "music_review",
    slug: "a-favorite-album",
    title: "A favorite album",
    body: "See my [listening notes](/garden/listening-notes).",
    metadata: { artist: "Example Artist", album: "Example Album", rating: 8.5 },
    tags: ["music"],
});
const published = await content.publishEntry(review.id, review.version);
// Later edits use saveDraft(id, completeDraftInput, expectedVersion).
// restoreRevision copies an old snapshot into a new draft without publishing it.
```

Editor methods are `createEntry`, `getEditorEntry`, `listEditorEntries({ kind?, limit?, offset?, includeArchived? })`, `saveDraft`, `listRevisions`, `restoreRevision`, `publishEntry`, `unpublishEntry`, `archiveEntry`, and `restoreEntry`. Every mutation of an existing entry requires its current `expectedVersion`; stale/racing writes fail with `ContentError("CONFLICT")`.

Publishing reserves the URL, replaces tags and outgoing links, switches the published pointer, and updates dates in one transaction. Any failure rolls everything back. Unpublishing preserves drafts/history but hides the entry. Archiving is recoverable; restoring an archived published entry makes its published revision visible again. No hard-delete method is exposed.

Public methods are `listPublishedEntries({ kind?, q?, tag?, maturity?, limit?, offset? })`, `getPublishedEntry(kind, slug)`, `getBacklinks(kind, slug)`, `getOutgoingLinks(kind, slug)`, and `listPublishedTags(kind?)`. Summaries include `kind`, typed `metadata`, and canonical `path`. Search weights titles above summaries, artists, albums, and series, then body text. Pagination defaults to 20 and allows up to 100. Maturity filtering applies only to garden notes.

Links use the three link paths above. Markdown reference links and fragments/query strings are supported; external URLs, images, HTML, and code examples do not create backlinks. Relationships carry both destination kind and slug, so identical slugs in different sections never collide. Backlinks resolve aliases and begin working when a previously unresolved target is published. Outgoing links include `kind`, `slug`, `path`, `resolvedSlug`, and `resolvedPath`; hidden/missing targets resolve to `null`.

## HTTP API and garden compatibility

| Endpoint | Behavior |
| --- | --- |
| `GET /api/content/entries` | Published summaries; filters: `kind`, `q`, `tag`, `maturity`, `limit`, `offset` |
| `GET /api/content/entries/[kind]/[slug]` | `{ entry, backlinks, links }`; aliases redirect with 308 to the canonical API URL |
| `GET /api/content/tags?kind=blog_post` | Published topic counts, optionally scoped to a kind |

`getGarden()` / `GardenRepository` remain compatibility adapters using the same repository and pool. Existing note methods and `/api/garden/notes`, `/api/garden/notes/[slug]`, `/api/garden/tags` remain note-scoped, preserving the `note` response field and top-level `maturity`. Public responses gain additive kind/path/metadata information; backlinks may now contain posts or reviews. Garden editor methods reject IDs belonging to other content kinds.

All public JSON API endpoints render at request time and return `Cache-Control: no-store`. The next request after a successful publish reads the new revision without a rebuild. Draft/archived/missing entries return 404, invalid requests return 400, and database failures return a generic 503. Error logs contain codes rather than credentials. There are no public write endpoints: the future editor must authenticate the owner before calling server-only write methods.

## Published API reads

The blog reads only through `getPublishedContent()`. The index requests 20 published blog summaries per page, with older pages at `/blog/?page=2` and beyond. The article route uses `getBlogPost(slug)`. Historical slugs redirect to the canonical article. Draft-only, unpublished and archived entries return 404. The sitemap combines the primary site pages with published blog locations from `getSitemap()`.

The Markdown renderer supports GFM, drops raw HTML and sanitizes the generated markup. For paired desktop and mobile illustrations use a relative Markdown image like `![Description](figures/task-lifecycle.svg)`. Register its basename in `src/lib/content/markdown.ts` and store both SVGs (including the `-mobile.svg` variant) under `figures/`. The server checks that the published article references the illustration before serving it. Draft previews must stay outside the public output.

For photo rows, put one to three Markdown images on consecutive lines, with a blank line between rows. An optional italic line directly below the last image becomes the shared caption. Removing that line leaves the alt text intact. Use a level-two heading with the date in italics for each stop.

```md
## Place name *June 1–2*

![A road through the hills](figures/road-4x3.webp "On the way up.")
![A bike at the summit](figures/summit-3x4.webp)
*June 2, at the summit.*
```

Use 1600 × 1200 landscape or 960 × 1280 portrait WebP files with the corresponding suffix under `figures/`. Strip GPS metadata before sharing. Photo routes follow the same publication checks as diagrams. The Git repository is public, so pushing the image files makes them accessible there even if the article is a draft.

### Local caption editor

The image title in quotes above becomes the individual caption. Use each photo once per article. After building the site, run the local editor with `DATABASE_URL` set in the environment and `DRAFT_ID` set to the blog entry UUID. Keep the local preview URL private.

```sh
export PREVIEW_KEY=$(openssl rand -hex 16)
echo "http://127.0.0.1:43371/$PREVIEW_KEY/"
node --import tsx scripts/captions/server.ts
```

Click a caption or an empty field to edit it. Clear the field to remove it. Save draft (Cmd/Ctrl+S) checks the revision version and saves the changed captions only. Preview hides empty fields. This loopback-only server is separate from the deployed app. Optional `PREVIEW_FOLDER` points to an offline preview directory with a matching Markdown copy and relative assets. Save refreshes the HTML and Markdown there unless the Markdown has independent edits.

`003_publication_cache.sql` adds a singleton bigint generation. Publish, unpublish, archive, and restore increment it inside the existing content transaction; the new generation becomes visible with the commit. Draft saves and draft history restoration leave it unchanged. The repository and `getContent()` remain compatible and uncached; `getPublishedContent()` exposes cached published lists, topics, aggregate indices, and aggregate detail/graph results. Writers from a CLI or another server process need no framework action context or invalidation webhook.

Each public read checks the database generation before using an in-memory result. Cache keys include that generation and normalized validated arguments. A miss checks the generation again after its complete load, retrying up to three times rather than retaining mixed publication data. A later generation evicts older results, including cached 404s, so renames, aliases, tags, search, and links to other entries refresh together. One reader belongs to one database/pool. Each instance retains at most 128 results and approximately 8 MiB of serialized values for 15 minutes, with at most 16 pending distinct loads; concurrent identical misses share a load. Callers receive cloned values. Oversized results are returned without retention. Failures are never cached, and a failed/missing database fence fails closed instead of serving stale unpublished content.

**One database roundtrip remains on every warm read.** This does not avoid Neon waking up, cold server instances, or database network latency. A warm aggregate detail executes one generation query and zero entry/backlink/outgoing queries, compared with the previous three content queries in two roundtrip waves. A cold detail now executes two generation queries plus those three content queries in four waves; caching therefore adds work on misses. Simple lists previously used one query, so this change makes no claim of faster list responses without measurements. Hit rate and deployment instance reuse determine the practical benefit. No shared cache service is required on Vercel or a NAS; a cold instance starts with an empty cache while the database fence preserves cross-instance freshness.

Blog HTML and navigation responses use a dedicated snapshot without the API link graph. A cold post reads the generation, the published entry and the generation again. Its sanitized Markdown output shares the entry’s cache key and byte budget. A figure request checks the same publication snapshot and skips Markdown processing if the article is cold. The next article request can add the rendered body to that snapshot. The content and garden JSON APIs still load the full graph.

Freshness applies to network requests whose generation lookup follows the commit. An already running request may finish with its earlier snapshot; an already rendered page or browser history entry needs refresh to show edits. HTTP caching on API routes remains disabled so they cannot bypass this fence.

## Blog CDN

Only production Vercel responses for the blog index, its page numbers, canonical articles and their published diagrams and photos qualify. Browsers cache content-hashed photos for one hour and revalidate all other responses. Vercel can reuse a successful response for one hour. HTML, navigation JSON and all published image sizes share the `portfolio-published-blog` purge tag. The renderer checks the published article before serving a registered image on a cache miss. Local dynamic routes, regular previews, errors, redirects, APIs and the sitemap retain `no-store`.

Migration 005 installs a trigger and an empty queue. For the production database only, run `node --import tsx scripts/blog-cdn/enable.ts` in the Vercel production environment as an explicit provisioning step. This validates and applies migrations, inserts the singleton if absent and queues the first refresh. Ordinary builds never perform this step. Leave the row absent on other databases, including copies of production.

- Publishing, renaming through publication, unpublishing, archiving and restoring published blog posts increment `requested` in the same transaction. A rollback also undoes the increment. Draft saves and unrelated content do nothing.
- The repository sends an uncached HEAD to `https://www.bencharest.com/blog/?refresh=1` after commit. It sends no content or secrets. This only wakes the reader. Requests cannot enqueue work, change a post or select a tag. Failed notifications retry twice. Use the same HEAD to wake pending work manually after a network outage or an older CLI write.
- An origin read with pending work skips cache writes and uses Vercel's background execution. One worker claims a 45-second database lease, deletes the tag, waits 1.5 seconds and deletes it again to catch late responses. It acknowledges only the generation it claimed and repeats if another publication arrived. After a one-second propagation delay it fetches the index and first article in both formats. This warms the requesting region only.
- If a purge fails, the worker retries after one and four seconds. Persistent failures leave the job pending for a later origin request after lease expiry. Check Vercel logs for `[blog]` warnings and compare `requested` and `delivered` in `content.blog_cdn`. Recover by retrying the HEAD after the lease expires. Do not replay the content write.
- Removal is asynchronous. If a purge fails, previously public pages and images can remain available for up to an hour. A tab can reuse a page for 30 seconds. A browser can reuse a previously downloaded versioned photo for up to an hour even after a successful CDN purge. For urgent removals check the old slug, both page formats and any image URLs from the public domain.
- To roll back, set `BLOG_CDN_DISABLED=1` and redeploy. Delete the production tag using [foreground deletion](https://vercel.com/docs/caching/cdn-cache/purge) to flush any still-active deployment. Leave the trigger in place so changes accumulate for the next enablement.

### Direct SQL writes

Any SQL write outside the repository that changes public content must increment the fence **in the same transaction**, including deletions and changes to aliases, links, or entry tags. The CDN trigger only covers publication and archive columns. For other changes to public blog data, increment the queue as well and send the HEAD after commit. For example, a direct deletion requires both updates.

```sql
BEGIN;
DELETE FROM content.entries WHERE id = '00000000-0000-0000-0000-000000000000';
UPDATE content.blog_cdn SET requested = requested + 1 WHERE id = true;
UPDATE content.publication_state SET generation = generation + 1 WHERE id = true;
COMMIT;
```

Verify that the state update affects one row and roll back if it does not. Never reset the generation while an application instance is running. Database migrations must run before deploying this version; a missing state row/table is treated as unavailable. Writes that bypass this contract can leave a cached result visible until its retention expires.

## Tests with mock content

Run `npm run typecheck` and `npm run test:db`. Without `TEST_DATABASE_URL`, the runner creates and removes a disposable Postgres 17 container on a random loopback port. With `TEST_DATABASE_URL`, it uses a dedicated database ending in `_test` or `_e2e`. Optional `TEST_DATABASE_URL_POOLED` must target that same database: migrations use the direct connection while repository/HTTP operations test Neon pooling. The runner rejects application database URLs, including pooled/unpooled variants.

The suite starts one production Node server and verifies publication without rebuilds, all three types, metadata draft isolation/restoration, shared search/topics, cross-type links/redirects, namespace collisions, invalid metadata, legacy garden behavior, stale/racing edits, immutability, rollback, and migration integrity. It warms API responses before separate-process writes and verifies published data, aliases, private drafts, and immutable revisions. Static tests check static portfolio pages, dynamic blog and API routing, and exclusion of backend files. Cache tests count warm queries/loaders rather than inferring hits from timing, and cover two readers, negative results, concurrent/racing loads, retention/work bounds, caller mutation, and unavailable state. It also creates a separate disposable database, seeds the original garden schema with published and unpublished revisions, and verifies the migration preserves them. The test account therefore needs schema ownership and permission to create/drop its own temporary upgrade-test database. Test fixtures are removed with a transactional generation bump; no application database is seeded.

GitHub Actions runs the suite against Postgres 17 on pull requests and pushes to `main`.

## Extending and self-hosting

To add another content type, extend the kind and metadata validators, path mapping, and database kind/metadata constraints in a new migration. Shared publishing, history, search, tags, aliases, and links are reused. Keep content-specific fields on revisions so drafts remain isolated.

You can move the Node server to the NAS while keeping Neon hosted. To migrate the database later, stop writes, take a direct-connection `pg_dump`, restore it into the NAS's Postgres database, verify it, and switch `DATABASE_URL`. Keep Postgres on the private container network with a durable volume and scheduled backups. Object storage and its credentials move separately.

## Static output and legacy import

The build generates the static portfolio pages and bundles the Node server. It never reads a database or emits article files. The origin serves dynamic pages with `no-store` except for eligible production blog views described above.

Run `npm run db:import-legacy` explicitly after migrations to convert the previous `content.js` posts into Markdown database entries. Only `published: true` entries are published. Existing current or historical blog slugs are skipped, never overwritten, so reruns preserve later edits. Imports are not part of builds or deployments.

The importer creates drafts and publishes requested entries in separate repository transactions. If publishing fails after creation, the safe draft remains reserved; a rerun reports it as skipped. Diagnose the failure and publish that entry explicitly rather than expecting the importer to overwrite it.
