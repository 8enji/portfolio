import { unified } from 'unified';
import parse from 'remark-parse';
import { photoPath } from '../../src/lib/content/markdown.js';

const parser = unified().use(parse);

// Patch only the named image titles and italic caption lines. Keep all other
// Markdown byte-for-byte intact, including alternative text and section dates.
export function updateCaptions(source: string, changes: Record<string, string>) {
  const pending = new Map(Object.entries(changes));
  const edits: { start: number; end: number; text: string }[] = [];
  for (const block of parser.parse(source).children) {
    if (block.type !== 'paragraph') continue;
    const items = block.children.filter(n => n.type !== 'text' || n.value.trim());
    const last = items.at(-1);
    const caption = last?.type === 'emphasis' ? last : undefined;
    if (caption) items.pop();
    const photos = items.filter(n => n.type === 'image');
    if (!photos.length || photos.length !== items.length || !photos.every(n => photoPath.test(n.url))) continue;

    for (const photo of photos) {
      const value = pending.get(photo.url);
      if (value === undefined) continue;
      const start = source.indexOf('](' + photo.url, photo.position!.start.offset!) + 2 + photo.url.length;
      const end = photo.position!.end.offset! - 1;
      if (start < photo.position!.start.offset! || start > end || source[end] !== ')') throw Error('Unexpected image');
      const literal = value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('\\', '&#92;');
      edits.push({ start, end, text: literal ? ' "' + literal + '"' : '' });
      pending.delete(photo.url);
    }

    const key = 'row:' + photos[0].url;
    const value = pending.get(key);
    if (value === undefined) continue;
    const start = photos.at(-1)!.position!.end.offset!;
    const end = caption?.position!.end.offset ?? start;
    const literal = value.replace(/[&\\*_`~\[\]<>]/g, char => '&#' + char.charCodeAt(0) + ';');
    edits.push({ start, end, text: literal ? '\n*' + literal + '*' : '' });
    pending.delete(key);
  }
  if (pending.size) throw Error('Unknown photo');
  for (const {start, end, text} of edits.reverse()) {
    source = source.slice(0, start) + text + source.slice(end);
  }
  return source;
}
