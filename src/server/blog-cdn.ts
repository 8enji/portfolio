import { dangerouslyDeleteByTag, waitUntil } from '@vercel/functions';
import { blogOrigin, refreshBlog } from '../lib/content/blog-refresh.js';
import { getContentPool } from '../lib/content/pool.js';
import { photoFiles } from '../lib/content/photo-assets.js';
import { figures } from '../lib/content/markdown.js';

const tag = 'portfolio-published-blog';
const fragment = 'application/vnd.bencharest.page+json';

export function isBlogView(url: URL) {
  if (url.pathname === '/blog/') return !url.search || /^\?page=[1-9]\d*$/.test(url.search);
  if (url.search) return false;
  if (/^\/post\/[a-z0-9-]+\/$/.test(url.pathname)) return true;
  if (photoFiles.has(url.pathname.replace(/^\/post\/[a-z0-9-]+\//, ''))) return true;
  const diagram = /^\/post\/[a-z0-9-]+\/figures\/([a-z-]+)\.svg$/.exec(url.pathname);
  return !!diagram && figures.has(diagram[1].replace(/-mobile$/, ''));
}

export function cacheBlogView(url: URL, response: Response, cacheTag = tag) {
  if (!isBlogView(url) || response.status !== 200 || response.headers.has('set-cookie')) return;
  if (response.headers.get('vary') !== 'Accept') return;
  // Keep published images on the same purge tag as the article.
  if (url.pathname.endsWith('.avif') && response.headers.get('content-type') !== 'image/avif') return;
  if (url.pathname.endsWith('.webp') && response.headers.get('content-type') !== 'image/webp') return;
  if (url.pathname.endsWith('.svg') && !response.headers.get('content-type')?.startsWith('image/svg+xml')) return;
  // Versioned photos can be reused without a round trip. Bound browser
  // freshness to the same hour as the CDN, since unpublishing cannot purge clients.
  const photo = photoFiles.get(url.pathname.replace(/^\/post\/[a-z0-9-]+\//, ''));
  response.headers.set('Cache-Control', photo?.versioned
    ? 'public, max-age=3600, immutable' : 'public, max-age=0, must-revalidate');
  response.headers.set('Vercel-CDN-Cache-Control', 'max-age=3600, must-revalidate');
  response.headers.set('Vercel-Cache-Tag', cacheTag);
}

async function warmViews(path: string) {
  const [data] = await Promise.all([fragment, 'text/html'].map(async accept => {
    const response = await fetch(blogOrigin + path, {
      headers: { Accept: accept }, redirect: 'error', signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error('Could not warm published blog');
    return response.text();
  }));
  return JSON.parse(data).main as string;
}

async function warmBlog() {
  const main = await warmViews('/blog/');
  const first = main.match(/href="(\/post\/[a-z0-9-]+\/)"/)?.[1];
  if (first) await warmViews(first);
}

// Called only by the Vercel adapter. A pending refresh, disabled queue or
// missing migration leaves the renderer's original no-store policy intact.
export async function applyBlogCdn(url: URL, response: Response) {
  if (process.env.VERCEL_ENV !== 'production' || process.env.BLOG_CDN_DISABLED === '1') return;
  if (!isBlogView(url) && !(url.pathname === '/blog/' && url.search === '?refresh=1')) return;
  if (response.status >= 500) return;
  try {
    const pool = getContentPool();
    const { rows: [state] } = await pool.query<{ pending: boolean }>(
      'SELECT requested > delivered AS pending FROM content.blog_cdn WHERE id');
    if (!state) return;
    if (state.pending) {
      waitUntil(refreshBlog(pool, {
        purge: () => dangerouslyDeleteByTag(tag), warm: warmBlog,
      }).catch(() => console.error('[blog] Pending refresh could not finish')));
    } else {
      cacheBlogView(url, response);
    }
  } catch {
    console.error('[blog] CDN state unavailable. Serving uncached content.');
  }
}
