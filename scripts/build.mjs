import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import vm from 'node:vm';

const root = fileURLToPath(new URL('../', import.meta.url));
const context = vm.createContext({});
context.window = context;
for (const file of ['content.js', 'pages.js']) {
  vm.runInContext(await readFile(root + file, 'utf8'), context, { filename: file });
}
const { SITE, Portfolio: P } = context;
const template = await readFile(root + 'templates/index.html', 'utf8');
const routes = P.keys.map(key => ({ key }));
routes.push(...Object.keys(SITE.posts).map(slug => ({ key: 'post', slug })), { key: 'notfound' });
const sitemap = [];
const previewAlt = 'Ben Charest in black lettering on a textured orange, yellow and red gradient';
for (const { key, slug } of routes) {
  const meta = P.metadata(key, slug);
  const esc = P.escape;
  const head = [
    `<title>${esc(meta.title)}</title>`,
    `<meta name="description" content="${esc(meta.description)}" />`,
    `<meta name="author" content="${esc(SITE.name)}" />`,
    `<meta name="robots" content="${meta.robots}" />`,
    `<link rel="canonical" href="${esc(meta.url)}" />`,
    ...['title', 'description', 'url', 'type', 'image'].map(name => `<meta property="og:${name}" content="${esc(meta[name])}" />`),
    `<meta property="og:site_name" content="${esc(SITE.name)}" />`,
    '<meta property="og:locale" content="en_US" />',
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    `<meta property="og:image:alt" content="${esc(previewAlt)}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    '<meta name="twitter:creator" content="@bcharest_dev" />',
    ...['title', 'description', 'image'].map(name => `<meta name="twitter:${name}" content="${esc(meta[name])}" />`),
    `<meta name="twitter:image:alt" content="${esc(previewAlt)}" />`,
    `<script type="application/ld+json" id="structured-data">${JSON.stringify(P.structuredData(key, slug)).replace(/</g, '\\u003c')}</script>`
  ].join('\n');
  const active = key === 'post' ? 'blog' : key;
  const nav = `<nav id="primary-nav" class="rail" aria-label="Primary">\n${P.keys.map(item =>
    `  <a href="${P.path(item)}" data-route="${item}"${item === active ? ' class="current" aria-current="page"' : ''}>${item[0].toUpperCase() + item.slice(1)}</a>`
  ).join('\n')}\n</nav>`;
  const html = template.replace('<!-- SEO_HEAD -->', () => head)
    .replace('<!-- PAGE_KEY -->', key)
    .replace('<!-- PRIMARY_NAV -->', () => nav)
    .replace('<!-- PAGE_HTML -->', () => P.render(key, slug));
  const pathname = key === 'notfound' ? '/404.html' : P.path(key, slug);
  const file = pathname.endsWith('/') ? pathname.slice(1) + 'index.html' : pathname.slice(1);
  await mkdir(dirname(root + file), { recursive: true });
  await writeFile(root + file, html);
  if (!meta.robots.startsWith('noindex')) sitemap.push(meta.url);
}
await writeFile(root + 'sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  sitemap.map(url => `  <url><loc>${P.escape(url)}</loc></url>`).join('\n') + '\n</urlset>\n');
await writeFile(root + 'robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE.url}/sitemap.xml\n`);
console.log(`Built ${routes.length} pages; ${sitemap.length} indexable URLs in sitemap.xml.`);
