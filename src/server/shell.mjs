import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Only the three trusted, checked-in site files run here. Pass page data as
// arguments so two concurrent renders never mutate a shared post registry.
const { urls, fontFaces, latinFonts, drowner } = JSON.parse(readFileSync('templates/assets.json', 'utf8'));
const context = vm.createContext({});
context.window = context;
for (const file of ['content.js', 'pages.js']) {
  vm.runInContext(readFileSync(file, 'utf8'), context, { filename: file });
}
export const { SITE, Portfolio: P } = context;
const template = readFileSync('templates/index.html', 'utf8')
  .replace('{{drowner}}', drowner)
  .replace('/* LOCAL_FONTS */', fontFaces.join('\n  '))
  .replace(/\{\{asset:([^}]+)\}\}/g, (_, file) => {
    if (!urls[file]) throw new Error('Missing asset ' + file);
    return urls[file];
  });
const previewAlt = 'Ben Charest in black lettering on a textured orange, yellow and red gradient';
/** @param {string} key
 * @param {{post?: object, main?: string, pageNumber?: number, noindex?: boolean}} options */
export function pageData(key, { post, main, pageNumber = 1, noindex = false } = {}) {
  const slug = post?.slug;
  const meta = P.metadata(key, slug, post, SITE.url + urls['social-preview.png']);
  if (noindex) meta.robots = 'noindex, nofollow';
  if (pageNumber > 1) meta.url += '?page=' + pageNumber;
  return { key, main: main ?? P.render(key, slug), meta, structuredData: P.structuredData(key, slug, post, meta) };
}

/** @param {string} key @param {Parameters<typeof pageData>[1]} [options] */
export function page(key, options) {
  const { main, meta, structuredData } = pageData(key, options);
  // Only hint the Latin faces used by the initial view. CSS still selects
  // additional Unicode ranges and the scroll cue's font on demand.
  const fonts = [];
  if (key !== 'post') fonts.push('archivo-black');
  if (key === 'blog' && main.includes('class="title"')) fonts.push('newsreader-medium');
  else if (key !== 'home') fonts.push('newsreader');
  if (['work', 'blog', 'post', 'notfound'].includes(key)) fonts.push('jetbrains-mono');
  if (key === 'work' || key === 'socials' || main.includes('<em>')) fonts.push('newsreader-italic');
  const esc = P.escape;
  const head = [
    ...fonts.map(name => `<link rel="preload" href="${latinFonts[name]}" as="font" type="font/woff2" crossorigin />`),
    `<title>${esc(meta.title)}</title>`,
    ...(key === 'home' ? ['<meta name="google-site-verification" content="2KgnG1W_GXly5r45BgW0qQUT7pihvF6jZY2QVT42Ts8" />'] : []),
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
    `<script type="application/ld+json" id="structured-data">${JSON.stringify(structuredData).replace(/</g, '\\u003c')}</script>`
  ].join('\n');
  const nav = key === 'post' ? '' : P.navigation(key);
  return template.replace('<!-- SEO_HEAD -->', () => head)
    .replace('<!-- PAGE_KEY -->', key)
    .replace('<!-- PRIMARY_NAV -->', () => nav)
    .replace('<!-- PAGE_HTML -->', () => main);
}
