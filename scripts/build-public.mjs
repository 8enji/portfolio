// Generate the user's original static frontend, then expose only public files.
import './build.mjs';
import { readFile, mkdir, copyFile, readdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, 'dist/public');
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
const context = vm.createContext({});
context.window = context;
for (const file of ['content.js', 'pages.js']) vm.runInContext(await readFile(join(root, file), 'utf8'), context, { filename: file });
const { SITE, Portfolio } = context;
const assets = ['content.js', 'pages.js', 'robots.txt', 'sitemap.xml', '404.html',
  'apple-touch-icon.png', 'crackle-mask.png', 'favicon.ico', 'favicon.svg', 'grain-dark.png',
  'grain-light.png', 'letterpress-mask.png', 'social-preview.png', 'social-preview.svg'];
const pages = Portfolio.keys.map(key => Portfolio.path(key));
for (const slug of Object.keys(SITE.posts)) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error('Invalid static post slug');
  pages.push(Portfolio.path('post', slug));
}
for (const path of pages) assets.push(path.slice(1) + 'index.html');
for (const file of assets) {
  await mkdir(dirname(join(output, file)), { recursive: true });
  await copyFile(join(root, file), join(output, file));
}
await mkdir(join(output, 'fonts'), { recursive: true });
for (const font of await readdir(join(root, 'fonts'))) {
  if (/\.(?:otf|ttf|woff2?)$/.test(font)) await copyFile(join(root, 'fonts', font), join(output, 'fonts', font));
}
// No runtime template or database content is generated for the frontend.
await rm(join(root, 'dist/runtime.json'), { force: true });
console.log('Copied original static frontend; database access is API-only.');
