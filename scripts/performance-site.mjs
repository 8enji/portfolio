// Serve each build with identical content, without contacting Vercel or a database.
import { once } from 'node:events';
import { readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

const types = { html: 'text/html; charset=utf-8', js: 'text/javascript', json: 'application/json',
  svg: 'image/svg+xml', png: 'image/png', ico: 'image/x-icon', woff2: 'font/woff2' };

export async function serveBuild(directory) {
  const files = new Map();
  function add(path, type, data) {
    const headers = { 'Content-Type': types[type] };
    if (['html', 'js', 'json', 'svg'].includes(type)) {
      headers['Content-Encoding'] = 'gzip';
      data = gzipSync(data);
    }
    if (path.startsWith('/assets/')) headers['Cache-Control'] = 'public, max-age=31536000, immutable';
    files.set(path, { headers, data });
  }

  // shell.mjs reads the manifest and template relative to the working directory.
  const original = process.cwd();
  process.chdir(directory);
  try {
    const { P, page, pageData } = await import(pathToFileURL(resolve('src/server/shell.mjs')));
    const { blogRow, article } = await import(pathToFileURL(resolve('src/server/blog.ts')));
    const post = {
      kind: 'blog_post', slug: 'example', path: '/post/example/', tags: ['engineering'],
      title: 'Building a faster portfolio (or, measuring what matters)',
      summary: 'Notes on typography and loading times.', publishedAt: new Date('2026-05-01T12:00Z'),
      metadata: {}, body: 'How does a **heading** look before the *typeface* arrives?\n\n'.repeat(24),
    };
    const blog = { main: P.blogPage('<ul>' + blogRow(post) + '</ul>') };
    const html = article(post);
    add('/blog/', 'html', page('blog', blog));
    add(post.path, 'html', html);
    add('/blog/#fragment', 'json', JSON.stringify(pageData('blog', blog)));
    const main = html.match(/<main class="post"[\s\S]*?<\/main>/)[0];
    add(post.path + '#fragment', 'json', JSON.stringify(pageData('post', { post, main })));
    for (const path of ['/', '/about/', '/work/', '/socials/']) {
      add(path, 'html', readFileSync('dist/public' + path + 'index.html'));
    }
    for (const file of readdirSync('dist/public/assets')) {
      const type = file.split('.').at(-1);
      if (types[type]) add('/assets/' + file, type, readFileSync('dist/public/assets/' + file));
    }
  } finally {
    process.chdir(original);
  }

  const server = createServer((req, res) => {
    const fragment = req.headers.accept === 'application/vnd.bencharest.page+json';
    const file = files.get(req.url + (fragment ? '#fragment' : ''));
    if (!file) return res.writeHead(404).end();
    res.writeHead(200, file.headers).end(file.data);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { origin: 'http://127.0.0.1:' + server.address().port, close: () => server.close() };
}
