// Generate the user's original static frontend, then expose only public files.
import './build.mjs';
import { mkdir, copyFile, readdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { P } from '../src/server/shell.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, 'dist/public');
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
const assets = ['content.js', 'pages.js', 'navigation.js', 'robots.txt', '404.html',
  'apple-touch-icon.png', 'crackle-mask.png', 'favicon.ico', 'favicon.svg', 'grain-dark.png',
  'grain-light.png', 'letterpress-mask.png', 'social-preview.png'];
const pages = P.keys.filter(key => key !== 'blog').map(key => P.path(key));
for (const path of pages) assets.push(path.slice(1) + 'index.html');
for (const file of assets) {
  await mkdir(dirname(join(output, file)), { recursive: true });
  await copyFile(join(root, file), join(output, file));
}
await mkdir(join(output, 'fonts'), { recursive: true });
for (const font of await readdir(join(root, 'fonts'))) {
  if (/\.(?:otf|ttf|woff2?)$/.test(font)) await copyFile(join(root, 'fonts', font), join(output, 'fonts', font));
}
