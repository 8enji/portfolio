import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, parse } from 'node:path';

// Only content-addressed files belong under /assets/. The server reads
// this same manifest so it never has to hash textures on a cold start.
export async function buildAssets(root) {
  const output = join(root, 'dist/public/assets');
  await mkdir(output, { recursive: true });
  const urls = {};
  const fontFaces = [];
  async function emit(file, data) {
    const { name, ext } = parse(file);
    const hash = createHash('sha256').update(data).digest('hex').slice(0, 16);
    const filename = name + '.' + hash + ext;
    await writeFile(join(output, filename), data);
    return '/assets/' + filename;
  }

  for (const file of ['favicon.ico', 'favicon.svg', 'apple-touch-icon.png', 'social-preview.png',
    'grain-dark.png', 'grain-light.png', 'letterpress-mask.png', 'crackle-mask.png',
    'fonts/Drowner-Free.otf', 'content.js', 'navigation.js', 'pages.js']) {
    urls[file] = await emit(file, await readFile(join(root, file)));
  }

  // Preserve optical sizing for Newsreader. Unicode ranges let the browser
  // fetch only the subsets needed by the current text.
  for (const [pkg, variant, styles] of [
    ['@fontsource/archivo-black', '400', { normal: '400' }],
    ['@fontsource-variable/newsreader', 'standard', { normal: '400 600', italic: '400' }],
    ['@fontsource-variable/jetbrains-mono', 'wght', { normal: '400 500' }],
  ]) {
    const dir = join(root, 'node_modules', pkg);
    const { id, family } = JSON.parse(await readFile(join(dir, 'metadata.json'), 'utf8'));
    const ranges = JSON.parse(await readFile(join(dir, 'unicode.json'), 'utf8'));
    await emit(id + '-license.txt', await readFile(join(dir, 'LICENSE')));
    for (const [style, weight] of Object.entries(styles)) {
      for (const [subset, range] of Object.entries(ranges)) {
        const file = [id, subset, variant, style].join('-') + '.woff2';
        const url = await emit(file, await readFile(join(dir, 'files', file)));
        fontFaces.push(`@font-face{font-family:'${family}';font-style:${style};font-weight:${weight};font-display:swap;src:url("${url}") format('woff2');unicode-range:${range}}`);
      }
    }
  }
  await writeFile(join(root, 'templates/assets.json'), JSON.stringify({ urls, fontFaces }, null, 2) + '\n');
}
