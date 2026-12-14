# Ben Charest’s portfolio

Static HTML portfolio with enhanced client navigation. Each route contains its
content, canonical URL, description, social metadata, and JSON-LD before JavaScript
runs. Old `/#/about` style links are migrated to `/about/` in the browser.

## Edit and preview

1. Edit copy, titles, descriptions, and the public origin in `content.js`.
2. Edit shared markup in `pages.js`, or styles and navigation in `templates/index.html`.
3. Run `npm ci` and `npm run build` with Node 24.
4. Preview with `npm start`.

Commit the generated HTML pages, `robots.txt`, and `sitemap.xml` along with source
changes. Deployment serves only `dist/public`, with API requests handled by the
backend; no SPA fallback rewrite is needed. Keep directory URLs (for example `/about/`) and configure the
host to serve `404.html` with HTTP 404 for unknown paths. Canonicals use
`https://www.bencharest.com`; redirect other hostnames and HTTP to that origin in
the hosting dashboard.

Posts default to drafts unless `published: true` is set. Draft pages have
`noindex, follow`, are labeled in the blog list, and are excluded from the sitemap.
Complete their title, dek, body, and optional description before publishing and
rebuilding. All post slugs must match a post in `content.js`.

`social-preview.png` is a screenshot of the homepage. To refresh it, capture the
1200 × 630 desktop viewport at 1× after the fonts and textures have loaded.
Increment the image version in `pages.js` and the `pages.js` version in
`templates/index.html`, then rebuild the static pages.

After deployment, submit `/sitemap.xml` in Google Search
Console and inspect the public `/`, `/about/`, and `/work/` URLs.

## Deployment

The `main` branch deploys to the existing `portfolio` project on Vercel in
`8enjis-projects`. Vercel runs `npm run build`, serves the original static files from
`dist/public`, and routes API requests to the Node backend using `vercel.json`. The apex domain redirects to
`www.bencharest.com`.

## Database backend

The frontend above is the original static placeholder. The database layer is
available through server-only repositories and read-only APIs; it does not add
pages, styles, navigation, or a frontend editor.

Use Node 24 for the backend:

```sh
npm ci
cp .env.example .env.local
# Configure the database URLs.
npm run db:migrate
npm run build
npm start
```

The Node server serves the original static frontend at `http://127.0.0.1:3000`
and the APIs at `/api/content/*` and `/api/garden/*`. Vercel serves the same static
files from `dist/public` and runs only API requests through `api/router.ts`.
Database publishing updates API responses immediately without a site rebuild.
The static placeholder pages continue to use `content.js` and the original build.

The backend retains drafts, immutable revisions, publish/unpublish,
archive/restore, optimistic concurrency, search, tags, aliases, typed metadata,
cross-content links/backlinks, and publication caching. It supports Neon or your
NAS's Postgres. Database records and credentials are never copied into public
assets. Existing static placeholder post data remains part of your frontend.

`npm run db:import-legacy` explicitly imports static post data into the database,
preserving draft status and skipping existing/reserved slugs. It never runs during
builds or overwrites later database edits. See [the database guide](docs/content-database.md).

Run `npm run typecheck`, `npm run build`, `npm test`, then
`node --import tsx scripts/db-test.ts`. The database runner uses disposable
Postgres 17 unless an isolated `TEST_DATABASE_URL` is configured.

Apply migrations before deployment. For NAS hosting, use `npm start` behind a
reverse proxy and set `HOST=0.0.0.0`/`PORT` as needed. Only the allowlisted
`dist/public` directory is served; backend source and environment files stay
private.
