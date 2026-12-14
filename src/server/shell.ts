export interface Site {
  url: string;
  name: string;
  titles: Record<string, string>;
  descriptions: Record<string, string>;
  socials: { items: { name: string; href: string }[] };
  [key: string]: unknown;
}

export const escapeHtml = (value: unknown): string => String(value).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[character]!);

export interface Page {
  title: string;
  description: string;
  pathname: string;
  key: string;
  body: string;
  robots?: string;
  article?: { title: string; publishedAt: Date; updatedAt: Date };
  serverRendered?: boolean;
}

export function renderShell(template: string, site: Site, page: Page): string {
  const origin = new URL(site.url).origin;
  const url = origin + page.pathname;
  const image = origin + '/social-preview.png';
  const person = { '@type': 'Person', '@id': origin + '/#person', name: site.name,
    url: origin + '/', jobTitle: 'Backend Software Engineer',
    sameAs: site.socials.items.filter(item => /LinkedIn|GitHub|Twitter/.test(item.name)).map(item => item.href) };
  const webPage = { '@type': page.key === 'about' ? 'AboutPage' : page.key === 'socials' ? 'ContactPage' : 'WebPage',
    '@id': url + '#webpage', url, name: page.title, description: page.description, inLanguage: 'en',
    isPartOf: { '@id': origin + '/#website' }, about: { '@id': person['@id'] } };
  const graph: unknown[] = [person, { '@type': 'WebSite', '@id': origin + '/#website', url: origin + '/',
    name: site.name, inLanguage: 'en', author: { '@id': person['@id'] } }, webPage];
  if (page.article) graph.push({ '@type': page.key === 'post' ? 'BlogPosting' : 'Article', headline: page.article.title,
    description: page.description, url, author: { '@id': person['@id'] }, mainEntityOfPage: { '@id': webPage['@id'] },
    datePublished: page.article.publishedAt.toISOString(), dateModified: page.article.updatedAt.toISOString(), inLanguage: 'en' });
  const head = [
    `<title>${escapeHtml(page.title)}</title>`,
    `<meta name="description" content="${escapeHtml(page.description)}" />`,
    `<meta name="author" content="${escapeHtml(site.name)}" />`,
    `<meta name="robots" content="${page.robots ?? 'index, follow'}" />`,
    `<link rel="canonical" href="${escapeHtml(url)}" />`,
    ...Object.entries({ title: page.title, description: page.description, url, type: page.article ? 'article' : 'website', image })
      .map(([key, value]) => `<meta property="og:${key}" content="${escapeHtml(value)}" />`),
    `<meta property="og:site_name" content="${escapeHtml(site.name)}" />`,
    '<meta property="og:locale" content="en_US" />',
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta property="og:image:alt" content="Ben Charest — Backend Software Engineer" />',
    '<meta name="twitter:card" content="summary_large_image" />',
    '<meta name="twitter:creator" content="@bcharest_dev" />',
    ...Object.entries({ title: page.title, description: page.description, image })
      .map(([key, value]) => `<meta name="twitter:${key}" content="${escapeHtml(value)}" />`),
    '<meta name="twitter:image:alt" content="Ben Charest — Backend Software Engineer" />',
    `<script type="application/ld+json" id="structured-data">${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c')}</script>`
  ].join('\n');
  const active = ['post', 'garden', 'music'].includes(page.key) ? 'blog' : page.key;
  const keys = ['home', 'about', 'work', 'blog', 'socials'];
  const nav = `<nav id="primary-nav" class="rail" aria-label="Primary">\n${keys.map(key =>
    `<a href="${key === 'home' ? '/' : '/' + key + '/'}" data-route="${key}"${key === active ? ' class="current" aria-current="page"' : ''}>${key[0].toUpperCase() + key.slice(1)}</a>`).join('\n')}\n</nav>`;
  return template.replace('<!-- SEO_HEAD -->', () => head)
    .replace('<!-- PAGE_KEY -->', page.key)
    .replace('<!-- PRIMARY_NAV -->', () => nav)
    .replace('<!-- PAGE_HTML -->', () => page.body)
    .replace('<!-- SERVER_RENDERED -->', page.serverRendered ? 'data-server-rendered="true"' : '');
}
