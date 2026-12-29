// Private local editor. Never mounted by the public server or Vercel.
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { getContent } from '../../src/lib/content/server.js';
import { ContentError } from '../../src/lib/content/errors.js';
import { entryIdSchema, versionSchema, type Revision } from '../../src/lib/content/validation.js';
import { photoPath } from '../../src/lib/content/markdown.js';
import { article } from '../../src/server/blog.js';
import { updateCaptions } from './markdown.js';

const id = entryIdSchema.parse(process.env.DRAFT_ID);
const port = z.coerce.number().int().min(1024).max(65535).parse(process.env.PORT ?? 43371);
const host = '127.0.0.1:' + port;
const origin = 'http://' + host;
const base = '/' + z.string().regex(/^[a-f0-9]{32}$/).parse(process.env.PREVIEW_KEY) + '/';
const folder = process.env.PREVIEW_FOLDER;
const content = getContent();
const schema = z.object({
  version: versionSchema,
  changes: z.record(z.string().max(256), z.string().trim().max(4000).regex(/^[^\r\n\0]*$/)),
}).strict();
const style = await readFile(new URL('./editor.css', import.meta.url), 'utf8');
const script = await readFile(new URL('./editor.js', import.meta.url), 'utf8');

function preview(draft: Revision) {
  // The offline copy and the caption editor ship just the original WebPs.
  return article(draft, { offline: true }).replace(/<script defer src="[^"]+"><\/script>/g, '')
    .replaceAll('href="/blog/"', 'href="https://www.bencharest.com/blog/"')
    .replaceAll('href="/about/"', 'href="https://www.bencharest.com/about/"');
}

function editor(draft: Revision, version: number) {
  return preview(draft).replace('</head>', () => '<style>' + style + '</style></head>')
    .replace(/<a class="post-back"[^>]+>[^<]+<\/a>/, `<div class="tools" data-version="${version}">
      <span role="status">Private draft</span>
      <button id="preview" type="button">Preview</button>
      <button id="save" type="button" disabled title="Save draft (⌘S or Ctrl+S)">Save draft</button>
    </div>`)
    .replace('</body>', () => '<script>' + script + '</script></body>');
}

// Keep an optional offline copy in sync without overwriting local Markdown edits.
async function mirror(draft: Revision, previous: string) {
  if (!folder) return;
  const path = join(folder, draft.slug);
  const local = await readFile(path + '.md', 'utf8');
  if (local.trim() !== previous.trim() && local.trim() !== draft.body.trim()) throw Error('Local edits');
  const html = preview(draft).replaceAll('/assets/', './assets/')
    .replace(/<a class="post-back"[^>]+>[^<]+<\/a>/, `<a class="post-back" href="${origin + base}">Edit captions</a>`);
  await writeFile(path + '.html', html);
  await writeFile(path + '.md', draft.body + '\n');
}

const types: Record<string, string> = { png: 'image/png', svg: 'image/svg+xml', ico: 'image/x-icon', woff2: 'font/woff2' };
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:");
  const send = (status: number, data: string | Buffer = '', type = 'text/plain; charset=utf-8') => {
    res.writeHead(status, { 'Content-Type': type });
    res.end(data);
  };
  try {
    const url = req.url ?? '';
    if (req.headers.host !== host) return send(403);
    if (req.method === 'GET') {
      const asset = /^\/assets\/[\w-]+\.[a-f0-9]{16}\.(woff2|png|svg|ico)$/.exec(url);
      if (asset) return send(200, await readFile('dist/public' + url), types[asset[1]]);
      const file = url.slice(base.length);
      if (url.startsWith(base) && photoPath.test(file)) return send(200, await readFile(file), 'image/webp');
      if (url !== base) return send(404);
      const entry = await content.getEditorEntry(id);
      if (entry.kind !== 'blog_post' || entry.archivedAt) return send(404);
      return send(200, editor(entry.draft, entry.version), 'text/html; charset=utf-8');
    }
    if (req.method !== 'POST' || url !== base + 'save' || req.headers.origin !== origin ||
        req.headers['content-type'] !== 'application/json') return send(403);
    let raw = '';
    req.setEncoding('utf8');
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 500_000) return send(413);
    }
    const { version, changes } = schema.parse(JSON.parse(raw));
    const entry = await content.getEditorEntry(id);
    const { kind, title, slug, summary, tags, metadata, body } = entry.draft;
    if (kind !== 'blog_post' || entry.archivedAt || entry.version !== version) return send(409);
    let next: string;
    try { next = updateCaptions(body, changes); } catch { return send(400); }
    const saved = body === next ? entry : await content.saveDraft(id, {
      kind, title, slug, summary, tags, metadata, body: next,
    }, version);
    let synced = true;
    try { await mirror(saved.draft, body); } catch { synced = false; }
    send(200, JSON.stringify({ version: saved.version, synced }), 'application/json');
  } catch (error) {
    if (error instanceof ContentError) return send(409);
    if (error instanceof z.ZodError || error instanceof SyntaxError) return send(400);
    send(503, 'Draft unavailable. Please try again.');
  }
});
server.listen(port, '127.0.0.1', () => console.log('Local caption editor ready'));
