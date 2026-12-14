import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import rehypeSanitize from 'rehype-sanitize';
import rehypeStringify from 'rehype-stringify';

const markdown = unified().use(remarkParse).use(remarkGfm)
  .use(remarkRehype) // Raw HTML is dropped; content is Markdown, never executable MDX.
  .use(rehypeSanitize).use(rehypeStringify);

export async function renderMarkdown(body: string): Promise<string> {
  return String(await markdown.process(body))
    .replace(/<pre>/g, '<pre tabindex="0">')
    .replace(/<img /g, '<img loading="lazy" decoding="async" ')
    .replace(/<table>/g, '<div class="content-table" role="region" aria-label="Scrollable table" tabindex="0"><table>')
    .replace(/<\/table>/g, '</table></div>');
}
