// One-time local export. Use the original JPEGs for both article formats.
// node scripts/prepare-photos.mjs "/path/to/GDMBr Favorites"
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const run = promisify(execFile);
const directory = process.argv[2];
if (!directory) throw Error('Supply the folder of original JPEGs');
const scratch = await mkdtemp(join(tmpdir(), 'photo-export-'));
const files = (await readdir('figures')).filter(name => /^gdmbr-\d+-(4x3|3x4)\.webp$/.test(name));
const previews = {};
async function exportPhoto(name) {
  const stem = name.slice(0, -5);
  const input = join(directory, 'IMG_' + stem.split('-')[1] + '.jpeg');
  const png = join(scratch, stem + '.png');
  const wide = stem.endsWith('4x3');
  for (const width of wide ? [480, 720, 1024] : [480, 720]) {
    await run('sips', ['-m', '/System/Library/ColorSync/Profiles/sRGB Profile.icc',
      '--resampleWidth', String(width), '-s', 'format', 'png', input, '--out', png]);
    const output = 'figures/' + stem + '-' + width;
    await run('avifenc', ['-s', '6', '-j', '1', '-q', '54', '-y', '420',
      '--ignore-exif', '--ignore-icc', '--ignore-xmp', png, output + '.avif']);
    await run('cwebp', ['-quiet', '-q', '81', '-metadata', 'none', png, '-o', output + '.webp']);
  }
  const { stdout } = await run('cwebp', ['-quiet', '-resize', '8', '0', '-q', '28', '-metadata', 'none',
    'figures/' + stem + '-480.webp', '-o', '-'], { encoding: 'buffer' });
  previews[name] = stdout.toString('base64');
}
async function worker() {
  while (files.length) await exportPhoto(files.pop());
}
try {
  await Promise.all(Array.from({ length: 4 }, worker));
  await writeFile('figures/previews.json', JSON.stringify(previews, Object.keys(previews).sort(), 2) + '\n');
} finally {
  await rm(scratch, { recursive: true });
}
