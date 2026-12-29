import { readFileSync } from 'node:fs';

type Size = { width: number; format: 'webp' | 'avif'; hash: string };
const catalog: Record<string, { sizes: Size[]; preview?: string }> = JSON.parse(readFileSync('templates/photos.json', 'utf8'));
const variants = new Map<string, { src: string; srcSet: string; avif: string; style?: string }>();

// Only the original filename is stored in Markdown. Every variant must pass
// the same publication check, and hashes must match the current build.
export const photoFiles = new Map<string, { source: string; file: string; versioned: boolean }>();
for (const [source, { sizes, preview }] of Object.entries(catalog)) {
  photoFiles.set(source, { source, file: source, versioned: false });
  const candidates = { webp: [] as string[], avif: [] as string[] };
  let src = source;
  for (const { width, format, hash } of sizes) {
    const stem = source.slice(0, -5) + (width ? '-' + width : '');
    const url = stem + '.' + hash + '.' + format;
    photoFiles.set(url, { source, file: stem + '.' + format, versioned: true });
    if (width) candidates[format].push(url + ' ' + width + 'w');
    else src = url;
  }
  if (candidates.webp.length) variants.set(source, {
    src, srcSet: candidates.webp.join(', '), avif: candidates.avif.join(', '),
    style: preview ? 'background-image:url(data:image/webp;base64,' + preview + ')' : undefined,
  });
}

export function responsivePhoto(source: string, share: number) {
  const variant = variants.get(source);
  if (!variant) return undefined;
  return {
    ...variant,
    // Stacked on phones. The row is at most 800px wide on larger screens.
    sizes: `(max-width: 680px) 85vw, min(${Math.ceil(85 * share)}vw, ${Math.ceil(800 * share)}px)`,
  };
}
