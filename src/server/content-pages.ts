import { getPublishedContent } from '../lib/content/server.js';
import { listSchema, type EntryKind, type ListInput, type PublicEntrySummary } from '../lib/content/validation.js';
import { getRuntime } from './runtime.js';
import { escapeHtml as esc, renderShell } from './shell.js';
import { renderMarkdown } from './markdown.js';

export const sections = {
  garden_note: { key: 'garden', title: 'garden', path: '/garden/', description: 'Notes and ideas, growing over time.' },
  blog_post: { key: 'blog', title: 'blog', path: '/blog/', description: 'Writing about software engineering, AI coding agents, and things learned along the way.' },
  music_review: { key: 'music', title: 'music', path: '/reviews/music/', description: 'Albums, listening notes, and reviews.' }
} satisfies Record<EntryKind, { key: string; title: string; path: string; description: string }>;
const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' });
const links = '<nav class="content-sections" aria-label="Writing"><a href="/blog/">Blog</a><a href="/garden/">Garden</a><a href="/reviews/music/">Music reviews</a></nav>';
const skip = '<a class="content-skip" href="#content">Skip to content</a>';

function list(entries: PublicEntrySummary[]): string {
  return '<ul>' + entries.map(entry => {
    const category = entry.kind === 'garden_note' ? entry.metadata.maturity : entry.kind === 'music_review' ? entry.metadata.artist : entry.metadata.series ?? entry.tags[0] ?? 'Writing';
    return `<li><span class="category">${esc(category)}</span><a class="title" href="${esc(entry.path)}">${esc(entry.title)}</a></li>`;
  }).join('') + '</ul>';
}

export function html(body: string, status = 200): Response {
  return new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}

export function redirect(path: string): Response {
  return new Response(null, { status: 308, headers: { Location: path, 'Cache-Control': 'no-store' } });
}

export async function renderIndex(kind: EntryKind, input: ListInput): Promise<Response> {
  const query = listSchema.parse({ ...input, kind });
  const [result, { template, site }] = await Promise.all([getPublishedContent().getIndex(query), getRuntime()]);
  const section = sections[kind];
  const option = (value: string, label: string, current: string | undefined) => `<option value="${esc(value)}"${value === (current ?? '') ? ' selected' : ''}>${esc(label)}</option>`;
  const tags = [...result.tags];
  if (query.tag && !tags.some(tag => tag.slug === query.tag)) tags.push({ slug: query.tag, count: 0 });
  const filters = `<form class="content-filters" action="${section.path}" method="get">
    <label>Search<input type="search" name="q" value="${esc(query.q)}" maxlength="200" autocomplete="off"></label>
    <label>Topic<select name="tag">${option('', 'All topics', query.tag)}${tags.map(tag => option(tag.slug, `${tag.slug} (${tag.count})`, query.tag)).join('')}</select></label>
    ${kind === 'garden_note' ? `<label>Growth<select name="maturity">${option('', 'All stages', query.maturity)}${['seedling', 'budding', 'evergreen'].map(value => option(value, value, query.maturity)).join('')}</select></label>` : ''}
    <button type="submit">Find</button></form>`;
  const next = new URLSearchParams();
  if (query.q) next.set('q', query.q);
  if (query.tag) next.set('tag', query.tag);
  if (query.maturity) next.set('maturity', query.maturity);
  next.set('limit', String(query.limit));
  if (result.nextOffset !== null) next.set('offset', String(result.nextOffset));
  const entries = result.items.length ? list(result.items) : `<p class="content-empty">${query.q || query.tag || query.maturity ? 'No published entries match these filters.' : 'Nothing published here yet.'}</p>`;
  const body = `${skip}<main id="content" class="scroll blog live-content" tabindex="-1"><div><h1>${section.title}</h1>${links}${filters}${entries}${result.nextOffset !== null ? `<a class="content-next" href="${section.path}?${esc(next)}">Older entries →</a>` : ''}</div></main>`;
  return html(renderShell(template, site, { key: section.key, title: `${section.title[0].toUpperCase() + section.title.slice(1)} — ${site.name}`,
    description: section.description, pathname: section.path, body, serverRendered: true }));
}

export async function renderDocument(kind: EntryKind, slug: string, legacyPath = false, requestedPath?: string): Promise<Response> {
  const result = await getPublishedContent().getDocument(kind, slug);
  if (!result) return renderError(404);
  if (result.redirect || legacyPath || (requestedPath && requestedPath !== result.entry.path)) return redirect(result.entry.path);
  const { template, site } = await getRuntime();
  const { entry } = result;
  const section = sections[kind];
  const tags = entry.tags.length ? `<ul class="content-tags" aria-label="Topics">${entry.tags.map(tag => `<li><a href="${section.path}?tag=${encodeURIComponent(tag)}">${esc(tag)}</a></li>`).join('')}</ul>` : '';
  let details = '';
  if (entry.kind === 'garden_note') details = ` · ${esc(entry.metadata.maturity)}`;
  if (entry.kind === 'blog_post' && entry.metadata.series) details = ` · ${esc(entry.metadata.series)}`;
  if (entry.kind === 'music_review') details = ` · ${esc(entry.metadata.artist)} · ${esc(entry.metadata.album)}${entry.metadata.rating === undefined ? '' : ` · ${entry.metadata.rating}/10`}`;
  const listening = entry.kind === 'music_review' ? (entry.metadata.listeningLinks ?? []).filter(link => /^https?:\/\//i.test(link.url)) : [];
  const body = `${skip}<main id="content" class="scroll post live-content" tabindex="-1"><article>
    <p class="content-meta"><a href="${section.path}">← ${section.title}</a></p><h1 class="title">${esc(entry.title)}</h1>
    ${entry.summary ? `<p class="dek">${esc(entry.summary)}</p>` : ''}
    <p class="content-meta">Updated <time datetime="${entry.updatedAt.toISOString()}">${dateFormat.format(entry.updatedAt)}</time>${details}</p>${tags}
    <div class="body">${await renderMarkdown(entry.body)}</div>
    ${listening.length ? `<ul class="content-tags" aria-label="Listen">${listening.map(link => `<li><a href="${esc(link.url)}">${esc(link.label)}</a></li>`).join('')}</ul>` : ''}
    ${result.backlinks.length ? `<section class="content-backlinks blog" aria-labelledby="backlinks"><h2 id="backlinks">Linked from</h2>${list(result.backlinks)}</section>` : ''}
    </article></main>`;
  return html(renderShell(template, site, { key: section.key === 'blog' ? 'post' : section.key,
    title: `${entry.title} — ${site.name}`, description: entry.summary || section.description, pathname: entry.path,
    body, article: { title: entry.title, publishedAt: entry.publishedAt, updatedAt: entry.updatedAt }, serverRendered: true }));
}

export async function renderError(status: number): Promise<Response> {
  const { template, site } = await getRuntime();
  const title = status === 404 ? 'not found' : status === 400 ? 'invalid request' : 'temporarily unavailable';
  const message = status === 503 ? 'Content is temporarily unavailable. Please try again shortly.' : 'Check the address or return to the home page.';
  return html(renderShell(template, site, { key: 'notfound', title: `${title} — ${site.name}`, description: message,
    pathname: '/404.html', robots: 'noindex, follow', serverRendered: true,
    body: `${skip}<main id="content" class="about" tabindex="-1"><div><h1>${title}</h1><p>${message} <a href="/">Return home</a>.</p></div></main>` }), status);
}

export async function renderSitemap(): Promise<Response> {
  const [locations, { site }] = await Promise.all([getPublishedContent().getSitemap(), getRuntime()]);
  const paths = ['/', '/about/', '/work/', '/socials/', '/blog/', '/garden/', '/reviews/music/'];
  if (paths.length + locations.length > 50_000) throw new Error('Sitemap requires an index');
  const urls = paths.map(path => `<url><loc>${esc(site.url + path)}</loc></url>`).concat(locations.map(location =>
    `<url><loc>${esc(site.url + location.path)}</loc><lastmod>${location.updatedAt.toISOString()}</lastmod></url>`));
  return new Response('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls.join('\n') + '\n</urlset>\n',
    { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}
