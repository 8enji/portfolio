// One-time local export. Use the original JPEGs, never recompress the WebPs.
// node scripts/prepare-photos.mjs "/path/to/GDMBr Favorites"
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const run = promisify(execFile);
const directory = process.argv[2];
if (!directory) throw Error('Supply the folder of original JPEGs');
const scratch = await mkdtemp(join(tmpdir(), 'photo-export-'));
const files = (await readdir('figures')).filter(name => /^gdmbr-\d+-(4x3|3x4)\.webp$/.test(name));
async function exportPhoto(name) {
  const stem = name.slice(0, -5);
  const input = join(directory, 'IMG_' + stem.split('-')[1] + '.jpeg');
  const png = join(scratch, stem + '.png');
  const wide = stem.endsWith('4x3');
  for (const width of wide ? [480, 720, 1024] : [480, 720]) {
    await run('sips', ['-m', '/System/Library/ColorSync/Profiles/sRGB Profile.icc',
      '--resampleWidth', String(width), '-s', 'format', 'png', input, '--out', png]);
    const output = 'figures/' + stem + '-' + width;
    await run('cwebp', ['-quiet', '-q', '81', '-metadata', 'none', png, '-o', output + '.webp']);
  }
}
async function worker() {
  while (files.length) await exportPhoto(files.pop());
}
try {
  await Promise.all(Array.from({ length: 4 }, worker));
} finally {
  await rm(scratch, { recursive: true });
}
