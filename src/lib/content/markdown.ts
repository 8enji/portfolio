import { unified } from 'unified';
import parse from 'remark-parse';
import gfm from 'remark-gfm';
import rehype from 'remark-rehype';
import sanitize from 'rehype-sanitize';
import stringify from 'rehype-stringify';
import { visit } from 'unist-util-visit';
import { responsivePhoto } from './photo-assets.js';
import type { Root } from 'hast';

export const figures = new Set(['task-lifecycle', 'context-architecture']);
export const photoPath = /^figures\/[a-z0-9-]+-(4x3|3x4)\.webp$/;
const markdown = unified().use(parse).use(gfm).use(rehype).use(sanitize).use(() => (tree: Root, file) => {
  let firstPhoto = true;
  // Only add source elements for known local illustrations, after sanitizing user Markdown.
  visit(tree, 'element', (node, index, parent) => {
    // Adjacent photos form a row. An optional final italic line captions the row.
    if (node.tagName === 'p') {
      const items = node.children.filter(item => item.type !== 'text' || item.value.trim());
      const last = items.at(-1);
      const caption = last?.type === 'element' && last.tagName === 'em' ? last : undefined;
      if (caption) items.pop();
      if (!items.length || !items.every(item => item.type === 'element' && item.tagName === 'img'
        && photoPath.test(String(item.properties.src)))) return;
      node.tagName = 'figure';
      node.properties.className = ['photo-row'];
      node.children = [];
      const weight = (src: unknown) => String(src).endsWith('-4x3.webp') ? 16 : 9;
      const total = items.reduce((sum, img) => sum + (img.type === 'element' ? weight(img.properties.src) : 0), 0);
      for (const img of items) {
        if (img.type !== 'element') continue;
        const wide = String(img.properties.src).endsWith('-4x3.webp');
        const asset = file.data.offline ? undefined : responsivePhoto(String(img.properties.src), weight(img.properties.src) / total);
        if (asset) {
          const { src, srcSet, sizes, style } = asset;
          Object.assign(img.properties, { src, srcSet, sizes, style });
        }
        Object.assign(img.properties, {
          width: wide ? 1600 : 960, height: wide ? 1200 : 1280,
          fetchpriority: firstPhoto ? 'high' : undefined,
          loading: firstPhoto ? 'eager' : 'lazy', decoding: 'async',
        });
        firstPhoto = false;
        // A Markdown image title captions just that photo, even in a shared row.
        const title = img.properties.title;
        delete img.properties.title;
        const media: typeof node = asset?.avif ? {
          type: 'element', tagName: 'picture', properties: {},
          children: [
            { type: 'element', tagName: 'source', properties: {
              type: 'image/avif', srcSet: asset.avif, sizes: asset.sizes,
            }, children: [] },
            img,
          ],
        } : img;
        const photo: typeof node = { type: 'element', tagName: 'figure', properties: { className: ['photo'] }, children: [media] };
        if (typeof title === 'string' && title) {
          photo.children.push({ type: 'element', tagName: 'figcaption', properties: {},
            children: [{ type: 'text', value: title }] });
        }
        node.children.push(photo);
      }
      if (caption) node.children.push({ type: 'element', tagName: 'figcaption', properties: {}, children: [caption] });
      return;
    }
    if (node.tagName !== 'img' || !parent || index === undefined) return;
    const name = /^figures\/([a-z-]+)\.svg$/.exec(String(node.properties.src))?.[1];
    if (!name || !figures.has(name)) return;
    node.properties.loading = 'lazy';
    parent.children[index] = {
      type: 'element', tagName: 'picture', properties: { className: ['diagram', name] },
      children: [
        { type: 'element', tagName: 'source', properties: {
          media: '(max-width: 680px)', srcSet: `figures/${name}-mobile.svg`,
        }, children: [] }, node,
      ],
    };
  });
}).use(stringify);

export function renderMarkdown(source: string, offline = false) {
  return String(markdown.processSync({ value: source, data: { offline } }));
}
