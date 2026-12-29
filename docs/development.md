# Developing the portfolio

Static portfolio with a server-rendered Neon blog and enhanced client navigation. Each route contains its
content, canonical URL, description, social metadata, and JSON-LD before JavaScript
runs. Old `/#/about` style links are migrated to `/about/` in the browser.

## Edit and preview

1. Edit copy, titles, descriptions, and the public origin in `content.js`. Write titles as plain text. `navigation.js` italicizes them in the browser tab.
2. Edit shared markup in `pages.js`, styles in `templates/index.html`, and navigation in `navigation.js`.
3. Run `npm ci` and `npm run build` with Node 24.
4. Preview with `npm start`.

Commit the generated static HTML, `templates/assets.json` and `robots.txt` alongside source changes.

## Fonts and textures

The build hashes scripts, textures, icons, Fontsource fonts and the social preview into
`dist/public/assets/`. Those URLs are immutable for one year. Both static and
server-rendered pages use the same manifest. Fontsource provides Archivo Black,
Newsreader and JetBrains Mono locally, with Unicode subsets and font licenses.
The build subsets Newsreader for English prose, including numbers and common punctuation.
Its regular and italic files total about 69 KB. The Blog index preloads a 35 KB
medium face for article links. Articles share one variable subset for heavier weights.
All retain optical sizing. CSS fetches the complete Latin files for additional
characters and keeps the original Latin Extended and Vietnamese coverage.
The build also trims unused weights from Newsreader italic and JetBrains Mono.
The build converts Drowner to WOFF2 with all glyphs and embeds it once in each full HTML response.
Direct loads paint the gradient first and preload the four textures and the current page's Latin fonts.
The two grain passes and fine ink mask repeat at native resolution with different tile sizes.
The lower-resolution crackle mask still covers a 960 px square. All four PNGs total about 40 KB.
The navigation and content appear together once the fonts and decoded textures are ready.
After 800 ms or on keyboard input, the page appears immediately with whatever is available.
If a font is still loading, its fallback stays in place for that view. A later page can use the
downloaded font. The persistent navigation keeps its fallback until the rail is replaced.
When Georgia is installed, its local regular and italic faces use adjusted size and baseline
metrics to reduce differences in line wrapping. Other systems use the browser's serif fallback.
The two heading masks get high priority once the inline CSS arrives. Each view keeps
the layers available at reveal. If crackle is late, the fine letterpress layer stays
on its own. Without letterpress, the heading stays plain. The next view can use both
layers as soon as they are decoded. Without JavaScript, content is visible from the start.

## Blog

The shared server renders `/blog/`, `/post/<slug>/`, article figures, and
`/sitemap.xml` at request time. Mobile and desktop navigation both mount one page at a time.
The remaining pages work without a database.

Save Markdown through the content repository as a `blog_post`. The index pairs the first tag (or “Writing” for untagged posts) with a linked title.
The summary appears below the article headline. Only published revisions appear on the
site. Never copy draft text into `content.js`. Publishing queues a CDN refresh without
rebuilding. Cached responses can briefly show an earlier publication. See [the database guide](content-database.md)
for draft and publication operations.

## Social preview and search indexing

`social-preview.png` is a screenshot of the homepage. To refresh it, capture the
1200 × 630 desktop viewport at 1× after the fonts and textures have loaded.
Replace the image and run `npm run build` to update its URL automatically.

After deployment, submit `/sitemap.xml` in Google Search
Console and inspect the public `/`, `/about/`, and `/work/` URLs.

## Blog navigation and measurements

Direct links return complete HTML. Internal transitions fetch the same URL
with `Accept: application/vnd.bencharest.page+json` for just the server-rendered
main element, metadata and JSON-LD. Production Vercel caches successful public
pages in both formats and their published diagrams for up to one hour.
Both diagram sizes load lazily and share the publication purge tag.
A cache hit avoids the server and
database. An origin request still checks the publication generation.
See [CDN operation and rollback](content-database.md#blog-cdn) for the
purge path. Browser history keeps scroll offsets only.
Each server instance reuses sanitized article HTML in the bounded publication
cache. Static pages still work if the database is asleep or unavailable.

The router requests the blog index at low priority as soon as it starts on a
static page, before waiting for images and fonts. This can wake the database
even if the visitor never opens Blog. Each page loads only the fonts it
shows, and warms the faces other routes need once both the initial reveal and load event have occurred.
If the first tap beats the response,
the Blog heading opens immediately and the list fills in when ready. The blog warms
the first article, and hovering, focusing or pressing other links can start
their requests early. Hidden tabs and connections reporting data saver or 2G
skip speculative requests. A tab shares pending requests and reuses up to six
successful views for 30 seconds. A recent edit or removal can take that long to
appear on internal navigation. Reloading bypasses the tab cache but can still hit the CDN.

Run the read-only browser check against a running build with a published post.
Use a long article with diagrams to exercise scrolling and responsive images.

```sh
npx playwright install chromium
npm run test:blog
# Start at Home and open Blog after 500 ms
npm run test:blog -- --from-home
# Trace request timing or replay an identical response with added latency
npm run test:blog -- --from-home --trace
npm run test:blog -- --replay
# For comparison, point the same script at a running older build
BLOG_ORIGIN=http://127.0.0.1:3001 npm run test:blog -- --baseline
```

The script uses five fresh Chromium contexts per width (1366 and 390 px),
100 ms simulated latency, 10 Mbps down and 4 Mbps up. Override `RUNS` or
`LATENCY_MS` as needed. Compare medians from the same machine and dataset.
Times are in milliseconds. `fcp` measures the first contentful paint of the
starting page. `blog`, `post` and `back` measure from the click event until the frame after
the destination title appears in the viewport. Request counts cover opening
the index, opening the first article and using its back arrow, before scrolling.
The first run at each width also verifies history, focus, diagrams and the
document count after timing. Baseline mode skips these new behavior checks.

## Performance and visual checks

The `performance` job in GitHub Actions builds both revisions on one runner.
Pull requests compare against the base commit. Pushes compare against the previous
branch tip, or `main` for a new branch. Each build serves gzip-compressed text,
the original binary assets, and a fixed Blog fixture rendered by its own templates.
The comparison uses no database or external analytics requests.

To compare local edits against HEAD after installing dependencies, use a fresh
`dist/reference` directory and run these commands from the project root.

```sh
npm run build
mkdir dist/reference
git archive HEAD | tar -x -C dist/reference
(cd dist/reference && npm ci && npm run build)
npx playwright install chromium
npm run test:performance
```

Chromium opens a fresh 390 × 844 mobile context for each Home, About, Work and
Blog load. Each build gets three runs at 0.8, 1.6, 3 and 10 Mbps down, 4 Mbps up
and 100 ms latency. The job fails if median FCP or LCP increases by more than
both 150 ms and 20%, CLS grows by more than 0.02, or encoded font or total
response bodies grow by more than 4 KiB or 8 KiB respectively. Total includes
the document, prefetches and warmed fonts. Production-only scripts are checked
separately with local stubs. These lab measurements exclude CDN and backend latency.

Unthrottled mobile and desktop (1366 × 844) screenshots also cover Socials and
an example article. A change of more than 16 in any RGB channel creates a
warning and a highlighted diff for review, so intentional edits can pass.
The Actions summary shows medians. The `performance` artifact contains the
screenshots, summary and raw measurements including individual asset sizes
for 14 days. Local results are replaced in `dist/performance/` on each run.

## Deployment

The `main` branch deploys to the existing `portfolio` project on Vercel in
`8enjis-projects`. Vercel runs `npm run build`, serves the original static files from
`dist/public`, and routes blog, sitemap and API requests to the Node backend using `vercel.json`. The apex domain redirects to
`www.bencharest.com`.

On the production origin configured in `content.js`, `navigation.js` loads
[Vercel Speed Insights](https://vercel.com/8enjis-projects/portfolio/speed-insights)
and [Web Analytics](https://vercel.com/8enjis-projects/portfolio/analytics)
once after the window load event and the initial reveal. Local and preview hosts
skip collection. Web Analytics tracks changes to browser history automatically.
To verify a deployment in a regular browser, check for the scripts under
`/_vercel/speed-insights/` and `/_vercel/insights/` and for requests to
`/_vercel/speed-insights/vitals` and `/_vercel/insights/view`.

## Database backend

Use Node 24 for the backend:

```sh
npm ci
cp .env.example .env.local
# Configure the database URLs.
npm run db:migrate
npm run build
npm start
```

Run the site at `http://127.0.0.1:3000` from the repository root. The same
handler serves pages and read-only APIs on Node and Vercel. Keep the shared
template, `templates/assets.json`, `pages.js`, `content.js` and the `figures/` directory available to
the server alongside the built output.

The backend retains drafts, immutable revisions, publish/unpublish,
archive/restore, optimistic concurrency, search, tags, aliases, typed metadata,
cross-content links/backlinks, and publication caching. It supports Neon or your
NAS's Postgres. Database records and credentials are never copied into public
assets.

`npm run db:import-legacy` explicitly imports static post data into the database,
preserving draft status and skipping existing/reserved slugs. It never runs during
builds or overwrites later database edits. See [the database guide](content-database.md).

Run `npm run typecheck`, `npm run build`, `npm test`, then
`node --import tsx scripts/db-test.ts`. The database runner uses disposable
Postgres 17 unless an isolated `TEST_DATABASE_URL` is configured.

Apply migrations before deployment. For NAS hosting, use `npm start` behind a
reverse proxy and set `HOST=0.0.0.0`/`PORT` as needed. Only the allowlisted
`dist/public` directory is served. Backend source and environment files stay
private.
