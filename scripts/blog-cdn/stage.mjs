// Run from the repository root. No credentials, database or Git metadata
// are copied. This script only assembles a directory, never deploys it.
import { mkdtemp, cp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';

const stage = await mkdtemp(join(tmpdir(), 'blog-cdn-'));
const tag = 'preview-blog-' + randomUUID();
for (const path of ['api/router.ts', 'src', 'package.json', 'package-lock.json', 'tsconfig.json',
  'templates/index.html', 'content.js', 'pages.js', 'navigation.js', 'figures', 'fonts',
  'scripts/build.mjs', 'scripts/build-assets.mjs', 'scripts/build-public.mjs', 'scripts/build-server.mjs',
  'apple-touch-icon.png', 'crackle-mask.png', 'favicon.ico', 'favicon.svg', 'grain-dark.png',
  'grain-light.png', 'letterpress-mask.png', 'social-preview.png']) {
  await cp(path, join(stage, path), { recursive: true });
}
const fixture = await readFile('scripts/blog-cdn/fixture.ts', 'utf8');
await writeFile(join(stage, 'src/lib/content/server.ts'), fixture.replaceAll('../../src/lib/content/', './'));
const adapter = 'src/server/node-adapter.ts';
const source = await readFile(adapter, 'utf8');
const marker = 'if (!response) return false;';
assert.ok(source.includes(marker));
await writeFile(join(stage, adapter), `import { cacheBlogView } from './blog-cdn.js';
` + source.replace(marker, `${marker}
  response.headers.set('X-Spike-Render', crypto.randomUUID());
  if (process.env.VERCEL_ENV === 'preview' && vercelRewrite) cacheBlogView(url, response, '${tag}');`));
const config = JSON.parse(await readFile('vercel.json', 'utf8'));
config.headers.push({ source: '/(.*)', headers: [{ key: 'X-Robots-Tag', value: 'noindex' }] });
await writeFile(join(stage, 'vercel.json'), JSON.stringify(config));
console.log(JSON.stringify({ stage, tag }));
