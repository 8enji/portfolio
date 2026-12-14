# Ben Charest’s portfolio

The portfolio keeps its static HTML, paper treatment, typography, and enhanced
navigation. Blog posts, garden notes, music reviews, their APIs, and the sitemap
are rendered by a shared Node backend. Publishing database content takes effect
without rebuilding or redeploying the site.

## Run locally

Use Node 24. Install dependencies, then configure Postgres:

```sh
npm ci
cp .env.example .env.local
# Set DATABASE_URL and DATABASE_URL_UNPOOLED in .env.local.
npm run db:migrate
npm run build
npm start
```

Open `http://127.0.0.1:3000`. `npm run dev` builds the assets and watches server
source; rebuild after editing `content.js`, `pages.js`, or `templates/index.html`.
Builds do not connect to the database. With no database configured, static pages
still work and database routes return a generic 503.

Use a Neon pooled URL for application requests and its direct URL for migrations
and imports. Existing database users can keep the same URLs: migrations 001–003
are unchanged. For local Postgres or a NAS, see [the database guide](docs/content-database.md).

## Content and URLs

- Edit the static home/about/work/socials copy in `content.js`, shared rendering
  in `pages.js`, and styles/navigation in `templates/index.html`.
- Author database content with the server-only repository. It supports immutable
  revisions, drafts, publish/unpublish, archive/restore, optimistic concurrency,
  typed metadata, tags, full-text search, aliases, and cross-content backlinks.
- Public pages are `/blog/`, `/post/<slug>/`, `/garden/`, `/garden/<slug>/`,
  `/reviews/music/`, and `/reviews/music/<slug>/`. Legacy `/blog/<slug>` links
  redirect to published posts. Drafts, unpublished content, and archived content
  return 404, including at old aliases.
- Both `/api/content/*` and the compatible `/api/garden/*` read APIs are retained.
  Database pages read the repository directly rather than making HTTP calls to
  those APIs. There are no public write endpoints.
- The static mobile stack keeps its five sections; its writing section links to
  the live blog, garden, and reviews. Live content uses normal network navigation
  so the static router cannot overwrite it. Already opened pages need refresh
  after editing.

`content.js` retains the previous post data as an import source. To copy those
posts explicitly into an already migrated database, run:

```sh
npm run db:import-legacy
```

The importer converts HTML to Markdown, preserves draft status, publishes only
posts explicitly marked `published: true`, and skips existing or reserved slugs.
Reruns never overwrite database edits. Builds and deployments never import posts.
Source post data and former generated post pages are excluded from public assets.

## Verify

```sh
npm run typecheck
npm run build
npm test
node --import tsx scripts/db-test.ts
```

The database runner creates disposable Postgres 17 with Docker unless a dedicated
`TEST_DATABASE_URL` ending in `_test` or `_e2e` is supplied. It rejects application
database URLs. `npm run test:db` also builds and can read `.env.local`.

## Deployment

The `main` branch deploys to the existing `portfolio` project on Vercel in
`8enjis-projects`. Vercel installs dependencies and runs `npm run build`, serves
only `dist/public`, and routes database pages/APIs to `api/router.ts`. The function
bundle explicitly includes the private `dist/runtime.json` shell asset. Configure
server-side database URLs separately for production and preview, and apply
migrations before deploying code that requires them. Do not expose database URLs
in public JavaScript.

For a NAS, run the same build with Node 24 and launch `npm start` behind your
reverse proxy. Set `HOST=0.0.0.0` and `PORT` when needed. Only `dist/public` is
served as static files; server assets, migrations, and environment files remain
private. Keep the working directory at the repository root so environment-file
loading uses the expected location. `SITE_URL` optionally overrides the canonical
HTTP(S) origin, including in the live sitemap; it defaults to `content.js`.

The apex domain redirects to `www.bencharest.com`. Favicons and social preview
assets are preserved. The sitemap includes current published database URLs and
updates with publication changes.
