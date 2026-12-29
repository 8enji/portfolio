import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, parse } from 'node:path';
import subsetFont from 'subset-font';

// Keep common prose in one download and let CSS request the complete
// Latin file for everything else. Derive both ranges from the same set
// so document.fonts.load() never requests both for a space.
const english = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  + ` !"#$%&'()*+,-./:;=?@_\u00a0·–—‘’“”…•`;

function splitLatin(range) {
  const common = [], remainder = [];
  for (const part of range.split(',')) {
    const [start, end = start] = part.slice(2).split('-').map(n => parseInt(n, 16));
    for (let code = start; code <= end; code++) {
      const group = english.includes(String.fromCodePoint(code)) ? common : remainder;
      const last = group.at(-1);
      if (last && last[1] + 1 === code) last[1] = code;
      else group.push([code, code]);
    }
  }
  const format = spans => spans.map(([a, b]) =>
    'U+' + a.toString(16) + (a === b ? '' : '-' + b.toString(16))).join(',');
  return [format(common), format(remainder)];
}

// Only content-addressed files belong under /assets/. The server reads
// this same manifest so it never has to hash textures on a cold start.
export async function buildAssets(root) {
  const output = join(root, 'dist/public/assets');
  await mkdir(output, { recursive: true });
  const urls = {};
  const fontFaces = [];
  const latinFonts = {};
  const drowner = await subsetFont(await readFile(join(root, 'fonts/Drowner-Free.otf')), undefined, {
    targetFormat: 'woff2', keepAllGlyphs: true, preserveNameIds: [14],
  });
  async function emit(file, data) {
    const { name, ext } = parse(file);
    const hash = createHash('sha256').update(data).digest('hex').slice(0, 16);
    const filename = name + '.' + hash + ext;
    await writeFile(join(output, filename), data);
    return '/assets/' + filename;
  }

  for (const file of ['favicon.ico', 'favicon.svg', 'apple-touch-icon.png', 'social-preview.png',
    'grain-dark.png', 'grain-light.png', 'letterpress-mask.png', 'crackle-mask.png',
    'content.js', 'navigation.js', 'pages.js']) {
    urls[file] = await emit(file, await readFile(join(root, file)));
  }

  // A face can only be asked for the weights it declares below, so ship
  // the variable fonts without the ones it can never show. Every glyph,
  // feature and optical size stays, and the result renders identically.
  // Narrowing a range on a font with a second axis re-encodes its deltas
  // and can move an anti-aliased edge, so that case ships untouched.
  async function trim(data, declared, axes) {
    const [min, max = min] = declared.split(' ').map(Number);
    const axis = axes?.wght;
    if (!axis || min <= Number(axis.min)) return data;
    let wght;
    if (min === max && min === Number(axis.default)) wght = min;
    else if (Object.keys(axes).every(tag => tag === 'wght' || tag === 'ital')) wght = { min, max: Number(axis.max) };
    else return data;
    return subsetFont(data, undefined, {
      targetFormat: 'woff2', keepAllGlyphs: true, variationAxes: { wght },
      preserveNameIds: [14], // License URL
    });
  }

  // Preserve optical sizing for Newsreader. Unicode ranges let the browser
  // fetch only the subsets needed by the current text.
  for (const [pkg, variant, styles] of [
    ['@fontsource/archivo-black', '400', { normal: '400' }],
    ['@fontsource-variable/newsreader', 'standard', { normal: '400 600', italic: '400' }],
    ['@fontsource-variable/jetbrains-mono', 'wght', { normal: '400 500' }],
  ]) {
    const dir = join(root, 'node_modules', pkg);
    const { id, family, variable } = JSON.parse(await readFile(join(dir, 'metadata.json'), 'utf8'));
    const ranges = JSON.parse(await readFile(join(dir, 'unicode.json'), 'utf8'));
    await emit(id + '-license.txt', await readFile(join(dir, 'LICENSE')));
    for (const [style, weight] of Object.entries(styles)) {
      // CSS groups Unicode ranges by matching weight descriptors.
      // Use the same weight split for every upright Newsreader face.
      const splitWeight = id === 'newsreader' && style === 'normal';
      const weights = splitWeight ? ['400', '401 600'] : [weight];
      function face(url, range, declared, name = family) {
        fontFaces.push(`@font-face{font-family:'${name}';font-style:${style};font-weight:${declared};font-display:swap;src:url("${url}") format('woff2');unicode-range:${range}}`);
      }
      for (const [subset, range] of Object.entries(ranges)) {
        const file = [id, subset, variant, style].join('-') + '.woff2';
        const data = await trim(await readFile(join(dir, 'files', file)), weight, variable);
        let url = await emit(file, data);
        if (id === 'newsreader' && subset === 'latin') {
          const [common, remainder] = splitLatin(range);
          for (const w of weights) face(url, remainder, w);
          // Preserve optical sizing and the complete weight axis for
          // headings. Pin regular text at the original default weight.
          const options = { targetFormat: 'woff2', preserveNameIds: [14] };
          if (splitWeight) {
            const heavier = await subsetFont(data, english, options);
            face(await emit('newsreader-english-variable.woff2', heavier), common, '401 600');
            // The index uses one weight. Keep articles on the shared variable face.
            const medium = await subsetFont(data, english, { ...options, variationAxes: { wght: 500 } });
            latinFonts['newsreader-medium'] = await emit('newsreader-english-medium.woff2', medium);
            face(latinFonts['newsreader-medium'], common, '500', 'Newsreader Medium');
            options.variationAxes = { wght: 400 };
          }
          const regular = await subsetFont(data, english, options);
          url = await emit(file.replace('-latin-', '-english-'), regular);
          face(url, common, '400');
        } else {
          for (const w of weights) face(url, range, w);
        }
        if (subset === 'latin') latinFonts[style === 'italic' ? id + '-italic' : id] = url;
      }
    }
  }
  const photos = {};
  const previews = JSON.parse(await readFile(join(root, 'figures/previews.json'), 'utf8'));
  const files = (await readdir(join(root, 'figures'))).sort();
  for (const file of files.filter(name => /^[a-z0-9-]+-(4x3|3x4)\.webp$/.test(name))) {
    const stem = file.slice(0, -5);
    const sizes = [];
    for (const width of [480, 720, 1024, 0]) {
      for (const format of width ? ['webp', 'avif'] : ['webp']) {
        const name = width ? stem + '-' + width + '.' + format : file;
        if (!files.includes(name)) continue;
        const bytes = await readFile(join(root, 'figures', name));
        const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
        sizes.push({ width, format, hash });
      }
    }
    photos['figures/' + file] = { sizes, preview: previews[file] };
  }
  await writeFile(join(root, 'templates/photos.json'), JSON.stringify(photos, null, 2) + '\n');

  const manifest = { urls, fontFaces, latinFonts, drowner: drowner.toString('base64') };
  await writeFile(join(root, 'templates/assets.json'), JSON.stringify(manifest, null, 2) + '\n');
}
