import { applyBlogCdn } from "./blog-cdn.js";
import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleDynamic, isDynamicPath } from './handler.js';

// One adapter is used by Vercel and the NAS server. Vercel rewrites carry the
// public pathname explicitly because function invocations may use /api/router.
export function publicRequestUrl(raw: string, vercelRewrite = false): URL {
  const url = new URL(raw, 'http://localhost');
  if (vercelRewrite) {
    const paths = url.searchParams.getAll('__path');
    if (paths.length !== 1 || !paths[0].startsWith('/') || paths[0].startsWith('//') || /[?#\\\0]/.test(paths[0])) {
      throw new Error('Invalid public route');
    }
    const publicPath = new URL(paths[0], 'http://localhost');
    if (!isDynamicPath(publicPath.pathname) || publicPath.pathname === '/api/router') throw new Error('Invalid public route');
    url.pathname = publicPath.pathname;
    url.searchParams.delete('__path');
    // Rewrite captures are also appended as query fields by Vercel.
    if (url.pathname.startsWith('/post/')) {
      url.searchParams.delete('slug');
      url.searchParams.delete('file');
    }
  }
  return url;
}

export async function writeResponse(response: Response, outgoing: ServerResponse, head = false): Promise<void> {
  outgoing.statusCode = response.status;
  response.headers.forEach((value, key) => outgoing.setHeader(key, value));
  outgoing.end(head ? undefined : Buffer.from(await response.arrayBuffer()));
}

export async function handleNodeDynamic(incoming: IncomingMessage, outgoing: ServerResponse, vercelRewrite = false): Promise<boolean> {
  let url: URL;
  try { url = publicRequestUrl(incoming.url ?? '/', vercelRewrite); }
  catch {
    await writeResponse(Response.json({ error: 'Invalid content request' }, { status: 400, headers: { 'Cache-Control': 'no-store' } }), outgoing, incoming.method === 'HEAD');
    return true;
  }
  if (!isDynamicPath(url.pathname)) return false;
  if (!['GET', 'HEAD'].includes(incoming.method ?? 'GET')) {
    incoming.resume();
    await writeResponse(Response.json({ error: 'Method not allowed' }, { status: 405,
      headers: { Allow: 'GET, HEAD', 'Cache-Control': 'no-store' } }), outgoing);
    return true;
  }
  const response = await handleDynamic(new Request(url, {
    method: incoming.method ?? 'GET', headers: { Accept: incoming.headers.accept ?? '*/*' },
  }));
  if (!response) return false;
  if (vercelRewrite) await applyBlogCdn(url, response);
  incoming.resume();
  await writeResponse(response, outgoing, incoming.method === 'HEAD');
  return true;
}
