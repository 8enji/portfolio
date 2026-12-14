import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Only the three trusted, checked-in site files run here. Pass page data as
// arguments so two concurrent renders never mutate a shared post registry.
const context = vm.createContext({});
context.window = context;
for (const file of ['content.js', 'pages.js']) {
  vm.runInContext(readFileSync(file, 'utf8'), context, { filename: file });
}
export const { SITE, Portfolio: P } = context;
const template = readFileSync('templates/index.html', 'utf8');
const previewAlt = 'Ben Charest in black lettering on a textured orange, yellow and red gradient';
/** @param {string} key
 * @param {{post?: object, main?: string, pageNumber?: number, noindex?: boolean}} options */
export function page(key, { post, main, pageNumber = 1, noindex = false } = {}) {
  const slug = post?.slug;
  const meta = P.metadata(key, slug, post);
  if (noindex) meta.robots = 'noindex, nofollow';
  if (pageNumber > 1) meta.url += '?page=' + pageNumber;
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
    `<script type="application/ld+json" id="structured-data">${JSON.stringify(P.structuredData(key, slug, post, meta)).replace(/</g, '\\u003c')}</script>`
  ].join('\n');
  const active = key === 'post' ? 'blog' : key;
  const nav = `<nav id="primary-nav" class="rail" aria-label="Primary">\n${P.keys.map(item =>
    `  <a href="${P.path(item)}" data-route="${item}"${item === active ? ' class="current" aria-current="page"' : ''}>${item[0].toUpperCase() + item.slice(1)}</a>`
  ).join('\n')}\n</nav>`;
  return template.replace('<!-- SEO_HEAD -->', () => head)
    .replace('<!-- PAGE_KEY -->', key)
    .replace('<!-- PRIMARY_NAV -->', () => nav)
    .replace('<!-- PAGE_HTML -->', () => main ?? P.render(key, slug));
}
