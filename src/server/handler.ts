import { z, ZodError } from 'zod';
import { getPublishedContent } from '../lib/content/server.js';
import { contentHttpError, contentJson } from '../lib/content/http.js';
import { gardenNote, gardenSummary } from '../lib/garden/repository.js';
import { entryKindSchema, listSchema, slugSchema } from '../lib/content/validation.js';
import { listSchema as gardenListSchema } from '../lib/garden/validation.js';
import { renderDocument, renderError, renderIndex, renderSitemap, redirect } from './content-pages.js';

const tagsSchema = z.object({ kind: entryKindSchema.optional() }).strict();
export function isDynamicPath(path: string): boolean {
  return /^\/api(?:\/|$)/.test(path) || /^\/(?:garden|blog|post)(?:\/|$)/.test(path) ||
    /^\/reviews\/music(?:\/|$)/.test(path) || path === '/sitemap.xml';
}

async function api(url: URL): Promise<Response> {
  const parts = url.pathname.split('/').filter(Boolean).map(part => decodeURIComponent(part));
  const query = Object.fromEntries(url.searchParams);
  if (parts[1] === 'content') {
    if (parts.length === 3 && parts[2] === 'entries') {
      const parsed = listSchema.parse(query);
      return contentJson(await getPublishedContent().listPublishedEntries(parsed));
    }
    if (parts.length === 3 && parts[2] === 'tags') {
      const { kind } = tagsSchema.parse(query);
      return contentJson({ items: await getPublishedContent().listPublishedTags(kind) });
    }
    if (parts.length === 5 && parts[2] === 'entries') {
      const kind = entryKindSchema.parse(parts[3]);
      const slug = slugSchema.parse(parts[4]);
      const result = await getPublishedContent().getDocument(kind, slug);
      if (!result) return contentJson({ error: 'Content not found' }, 404);
      if (result.redirect) return redirect(`/api/content/entries/${kind}/${result.entry.slug}`);
      return contentJson({ entry: result.entry, backlinks: result.backlinks, links: result.links });
    }
  }
  if (parts[1] === 'garden') {
    if (parts.length === 3 && parts[2] === 'tags') return contentJson({ items: await getPublishedContent().listPublishedTags('garden_note') });
    if (parts.length === 3 && parts[2] === 'notes') {
      const parsed = gardenListSchema.parse(query);
      const result = await getPublishedContent().listPublishedEntries({ ...parsed, kind: 'garden_note' });
      return contentJson({ ...result, items: result.items.map(gardenSummary) });
    }
    if (parts.length === 4 && parts[2] === 'notes') {
      const slug = slugSchema.parse(parts[3]);
      const result = await getPublishedContent().getDocument('garden_note', slug);
      if (!result) return contentJson({ error: 'Note not found' }, 404);
      if (result.redirect) return redirect(`/api/garden/notes/${result.entry.slug}`);
      return contentJson({ note: gardenNote(result.entry), backlinks: result.backlinks.map(entry => entry.kind === 'garden_note' ? gardenSummary(entry) : entry), links: result.links });
    }
  }
  return contentJson({ error: 'Content not found' }, 404);
}

export async function handleDynamic(request: Request): Promise<Response | undefined> {
  const url = new URL(request.url);
  if (!isDynamicPath(url.pathname)) return undefined;
  let response: Response;
  if (!['GET', 'HEAD'].includes(request.method)) {
    response = contentJson({ error: 'Method not allowed' }, 405);
    response.headers.set('Allow', 'GET, HEAD');
  } else {
    try {
      if (url.pathname.startsWith('/api/')) response = await api(url);
      else if (url.pathname === '/sitemap.xml') response = await renderSitemap();
      else {
        const match = /^\/(garden|blog|post|reviews\/music)(?:\/([^/]+))?\/?$/.exec(url.pathname);
        if (!match) response = await renderError(404);
        else {
          const [, section, encodedSlug] = match;
          const kind = section === 'garden' ? 'garden_note' : section === 'reviews/music' ? 'music_review' : 'blog_post';
          if (encodedSlug) {
            const parsed = slugSchema.safeParse(decodeURIComponent(encodedSlug));
            response = parsed.success ? await renderDocument(kind, parsed.data, section === 'blog', url.pathname) : await renderError(404);
          } else if (section === 'post') response = await renderError(404);
          else if (!url.pathname.endsWith('/')) response = redirect(url.pathname + '/' + url.search);
          else {
            const query = Object.fromEntries(url.searchParams);
            // Native forms submit empty select values; public API validation remains strict.
            if (query.tag === '') delete query.tag;
            if (query.maturity === '') delete query.maturity;
            response = await renderIndex(kind, query);
          }
        }
      }
    } catch (error) {
      const invalid = error instanceof ZodError || error instanceof URIError;
      if (url.pathname.startsWith('/api/')) response = invalid ? contentJson({ error: 'Invalid content request' }, 400) : contentHttpError(error);
      else {
        if (!invalid) contentHttpError(error); // Logs only a safe error code.
        response = await renderError(invalid ? 400 : 503);
      }
    }
  }
  return request.method === 'HEAD' ? new Response(null, { status: response.status, headers: response.headers }) : response;
}
