import { readFileSync } from 'node:fs';

type Size = { file: string; width: number };
const catalog: Record<string, Size[]> = JSON.parse(readFileSync('templates/photos.json', 'utf8'));

// Only the original filename is stored in the editor's Markdown. A derivative
// must pass the very same publication check as its original.
export const photoFiles = new Map<string, string>();
for (const [source, sizes] of Object.entries(catalog)) {
  photoFiles.set(source, source);
  for (const size of sizes) photoFiles.set(size.file, source);
}

export function responsivePhoto(source: string, share: number) {
  const sizes = catalog[source];
  if (!sizes?.length) return {};
  return {
    srcSet: sizes.map(size => size.file + ' ' + size.width + 'w').join(', '),
    // Stacked on phones. The row is at most 800px wide on larger screens.
    sizes: `(max-width: 680px) 85vw, min(${Math.ceil(85 * share)}vw, ${Math.ceil(800 * share)}px)`,
  };
}
