import { readFile } from 'node:fs/promises';
import { unified } from 'unified';
import parse from 'remark-parse';
import gfm from 'remark-gfm';
import rehype from 'remark-rehype';
import sanitize from 'rehype-sanitize';
import stringify from 'rehype-stringify';
import { visit } from 'unist-util-visit';
import type { Root } from 'hast';
import type { PublicEntry, PublicEntrySummary, Revision } from '../lib/content/validation.js';
import { slugSchema } from '../lib/content/validation.js';
import { getPublishedContent } from '../lib/content/server.js';
import { page, SITE, P } from './shell.mjs';

const esc: (s: string) => string = P.escape;
const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const html = (body: string, status = 200) => new Response(body, {
  status, headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' },
});
const missing = () => html(page('notfound'), 404);

const figures = new Set(['task-lifecycle', 'context-architecture']);
const markdown = unified().use(parse).use(gfm).use(rehype).use(sanitize).use(() => (tree: Root) => {
  // Only add source elements for known local illustrations, after sanitizing user Markdown.
  visit(tree, 'element', (node, index, parent) => {
    if (node.tagName !== 'img' || !parent || index === undefined) return;
    const name = /^figures\/([a-z-]+)\.svg$/.exec(String(node.properties.src))?.[1];
    if (!name || !figures.has(name)) return;
    parent.children[index] = {
      type: 'element', tagName: 'picture', properties: { className: ['diagram', name] },
      children: [
        { type: 'element', tagName: 'source', properties: {
          media: '(max-width: 680px)', srcSet: `figures/${name}-mobile.svg`,
        }, children: [] }, node,
      ],
    };
  });
}).use(stringify);

function category(tags: string[]) {
  return esc((tags[0] ?? 'writing').replaceAll('-', ' ').replace(/^./, c => c.toUpperCase()));
}

function dateFormats(dateStyle: 'short' | 'medium') {
  return {
    written: new Intl.DateTimeFormat('en-US', { dateStyle, timeZone: 'UTC' }),
    published: new Intl.DateTimeFormat('en-US', { dateStyle, timeZone: 'America/Los_Angeles' }),
  };
}
const indexDates = dateFormats('short');
const articleDates = dateFormats('medium');

function postLabel(post: PublicEntrySummary | Revision, dates: ReturnType<typeof dateFormats>) {
  const label = category(post.tags);
  if (post.kind !== 'blog_post') return label;
  // Calendar dates have no time zone. Keep them on the author's chosen day.
  const day = post.metadata.writtenOn;
  if (day) return `${label} · <time datetime="${esc(day)}">${dates.written.format(new Date(day))}</time>`;
  if (!('publishedAt' in post)) return label;
  return `${label} · <time datetime="${post.publishedAt.toISOString()}">${dates.published.format(post.publishedAt)}</time>`;
}

// Give a closing parenthetical its own line without changing the stored title.
function heading(title: string) {
  const parts = /^(.+) (\([^()]+\))$/.exec(title);
  return parts ? esc(parts[1]) + ' <em>' + esc(parts[2]) + '</em>' : esc(title);
}

export function article(post: PublicEntry | Revision) {
  const published = 'publishedAt' in post;
  const body = String(markdown.processSync(post.body));
  const main = `<main class="post"><article>
    <a class="post-back" href="/blog/" aria-label="Back to blog">
      <svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M28 16H4m10-10L4 16l10 10"/>
      </svg>
    </a>
    <header>
      <p class="category">${postLabel(post, articleDates)}</p>
      <h1 class="title">${heading(post.title)}</h1>
      ${post.summary ? `<p class="dek">${esc(post.summary)}</p>` : ''}
    </header>
    <div class="sheet"><div class="reader" role="region" aria-label="Article text" tabindex="0">
      <div class="body" id="reading-start">${body}</div>
      <footer class="signoff"><a href="/blog/">← All posts</a><a href="#reading-start">Back to top ↑</a></footer>
    </div></div>
  </article></main>`;
  return page('post', { post, main, noindex: !published });
}

// The original index pairs a topic with a sentence-case title. Keep the
// author's capitalization intact in the article and its metadata.
export function blogRow(post: PublicEntrySummary | (Revision & { path: string })) {
  const title = post.title.replace(/(^|\(or, )([a-z])/g, (_, prefix, letter) => prefix + letter.toUpperCase());
  return `<li><span class="category">${postLabel(post, indexDates)}</span><a class="title" href="${esc(post.path)}">${esc(title)}</a></li>`;
}

const pageSize = 20;
function blogIndex(items: PublicEntrySummary[], number: number, more: boolean) {
  const rows = items.map(blogRow).join('');
  const pager = number > 1 || more ? `<nav class="pager" aria-label="Blog pages">
    ${number > 1 ? `<a href="/blog/${number === 2 ? '' : '?page=' + (number - 1)}">← Newer posts</a>` : ''}
    ${more ? `<a href="/blog/?page=${number + 1}">Older posts →</a>` : ''}
  </nav>` : '';
  return page('blog', { pageNumber: number, main: `<main class="scroll blog"><div>
    <h1>${esc(SITE.blog.h1)}</h1><div class="entries">${rows ? '<ul>' + rows + '</ul>' : '<p>' + esc(SITE.blog.intro) + '</p>'}${pager}</div>
  </div></main>` });
}

async function sitemap() {
  const locations = await getPublishedContent().getSitemap();
  const pages = P.keys.map((key: string) => `<url><loc>${esc(SITE.url + P.path(key))}</loc></url>`);
  for (const post of locations) {
    if (post.kind === 'blog_post') pages.push(`<url><loc>${esc(SITE.url + post.path)}</loc><lastmod>${post.updatedAt.toISOString()}</lastmod></url>`);
  }
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.join('\n')}\n</urlset>\n`,
    { headers: { ...headers, 'Content-Type': 'application/xml; charset=utf-8' } });
}

export async function blogResponse(url: URL): Promise<Response> {
  const path = url.pathname;
  const redirect = (location: string) => new Response(null, { status: 308, headers: { ...headers, Location: location } });
  if (path === '/sitemap.xml') return sitemap();
  if (path === '/blog') return redirect('/blog/' + url.search);
  if (path === '/blog/') {
    const number = Number(url.searchParams.get('page') ?? 1);
    if (!Number.isInteger(number) || number < 1 || (number - 1) * pageSize > 100000) return missing();
    const result = await getPublishedContent().listPublishedEntries({ kind: 'blog_post', limit: pageSize, offset: (number - 1) * pageSize });
    if (number > 1 && !result.items.length) return missing();
    return html(blogIndex(result.items, number, result.nextOffset !== null));
  }
  const match = /^\/post\/([^/]+)(?:\/(?:figures\/([a-z-]+)\.svg)?)?$/.exec(path);
  if (!match || !slugSchema.safeParse(match[1]).success) return missing();
  const [, slug, figure] = match;
  const name = figure?.replace(/-mobile$/, '');
  if (name && !figures.has(name)) return missing();
  const result = await getPublishedContent().getDocument('blog_post', slug);
  if (!result) return missing();
  const { entry } = result;
  if (result.redirect || (!figure && !path.endsWith('/'))) {
    return redirect(entry.path + (figure ? 'figures/' + figure + '.svg' : '') + url.search);
  }
  if (figure) {
    // Keep even the illustrations private until the referring revision goes live.
    if (!entry.body.includes(`figures/${name}.svg`)) return missing();
    return new Response(await readFile(`figures/${figure}.svg`, 'utf8'),
      { headers: { ...headers, 'Content-Type': 'image/svg+xml' } });
  }
  return html(article(entry));
}

export function unavailable() {
  return html(page('notfound', { main: '<main class="about"><div><h1>blog</h1><p>Posts are temporarily unavailable. <a href="/blog/">Try again</a>.</p></div></main>' }), 503);
}
