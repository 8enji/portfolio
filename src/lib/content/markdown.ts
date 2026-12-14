import { unified } from 'unified';
import parse from 'remark-parse';
import gfm from 'remark-gfm';
import rehype from 'remark-rehype';
import sanitize from 'rehype-sanitize';
import stringify from 'rehype-stringify';
import { visit } from 'unist-util-visit';
import type { Root } from 'hast';

export const figures = new Set(['task-lifecycle', 'context-architecture']);
const markdown = unified().use(parse).use(gfm).use(rehype).use(sanitize).use(() => (tree: Root) => {
  // Only add source elements for known local illustrations, after sanitizing user Markdown.
  visit(tree, 'element', (node, index, parent) => {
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

export function renderMarkdown(source: string) {
  return String(markdown.processSync(source));
}
