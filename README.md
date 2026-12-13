# Ben Charest’s portfolio

Static HTML portfolio with enhanced client navigation. Each route contains its
content, canonical URL, description, social metadata, and JSON-LD before JavaScript
runs. Old `/#/about` style links are migrated to `/about/` in the browser.

## Edit and preview

1. Edit copy, titles, descriptions, and the public origin in `content.js`.
2. Edit shared markup in `pages.js`, or styles and navigation in `templates/index.html`.
3. Run `node scripts/build.mjs` (Node 18+; no dependencies).
4. Preview with `python3 -m http.server 8766`.

Commit the generated HTML pages, `robots.txt`, and `sitemap.xml` along with source
changes. Deploy the repository root to the existing static host; no SPA fallback
rewrite is needed. Keep directory URLs (for example `/about/`) and configure the
host to serve `404.html` with HTTP 404 for unknown paths. Canonicals use
`https://www.bencharest.com`; redirect other hostnames and HTTP to that origin in
the hosting dashboard.

Posts default to drafts unless `published: true` is set. Draft pages have
`noindex, follow`, are labeled in the blog list, and are excluded from the sitemap.
Complete their title, dek, body, and optional description before publishing and
rebuilding. All post slugs must match a post in `content.js`.

`social-preview.png` is the 1200 × 630 sharing image. Its editable source is
`social-preview.svg`. After deployment, submit `/sitemap.xml` in Google Search
Console and inspect the public `/`, `/about/`, and `/work/` URLs.

## Deployment

The `main` branch deploys to the existing `portfolio` project on Vercel in
`8enjis-projects`. Vercel runs `node scripts/build.mjs` and serves the repository
root as static files using `vercel.json`. The apex domain redirects to
`www.bencharest.com`.
