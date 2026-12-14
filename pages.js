// Shared by the static build and browser so crawlers and readers get the same content.
(function () {
  const escape = value => String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
  const keys = ['home', 'about', 'work', 'blog', 'socials'];
  const path = (key, slug) => key === 'home' ? '/' :
    key === 'post' ? '/post/' + encodeURIComponent(slug) + '/' : '/' + key + '/';

  function route(pathname) {
    const parts = pathname.replace(/\/index\.html$/, '/').split('/').filter(Boolean);
    if (!parts.length) return { key: 'home' };
    if (parts.length === 1 && keys.includes(parts[0])) return { key: parts[0] };
    if (parts.length === 2 && parts[0] === 'post' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(parts[1])) {
      return { key: 'post', slug: parts[1] };
    }
    return { key: 'notfound' };
  }

  function metadata(key, slug) {
    const post = key === 'post' ? SITE.posts[slug] : null;
    const missing = key === 'notfound';
    return {
      title: missing ? 'Page not found — ' + SITE.name : post ? post.browserTitle : SITE.titles[key],
      description: missing ? 'The requested page could not be found.' : post ?
        (post.published ? (post.description || post.dek) : 'A draft engineering article by Ben Charest.') : SITE.descriptions[key],
      url: SITE.url + (missing ? '/404.html' : path(key, slug)),
      type: post && post.published ? 'article' : 'website',
      robots: missing || (post && !post.published) ? 'noindex, follow' : 'index, follow',
      image: SITE.url + '/social-preview.png'
    };
  }

  function structuredData(key, slug) {
    const meta = metadata(key, slug);
    const person = {
      '@type': 'Person', '@id': SITE.url + '/#person', name: SITE.name,
      url: SITE.url + '/', jobTitle: 'Backend Software Engineer',
      sameAs: SITE.socials.items.filter(item => /LinkedIn|GitHub|Twitter/.test(item.name)).map(item => item.href)
    };
    const page = {
      '@type': key === 'about' ? 'AboutPage' : key === 'socials' ? 'ContactPage' : 'WebPage',
      '@id': meta.url + '#webpage', url: meta.url, name: meta.title,
      description: meta.description, inLanguage: 'en',
      isPartOf: { '@id': SITE.url + '/#website' }, about: { '@id': person['@id'] }
    };
    const graph = [person, {
      '@type': 'WebSite', '@id': SITE.url + '/#website', url: SITE.url + '/',
      name: SITE.name, inLanguage: 'en', author: { '@id': person['@id'] }
    }, page];
    if (key === 'post' && SITE.posts[slug].published) {
      graph.push({ '@type': 'BlogPosting', headline: SITE.posts[slug].title,
        description: meta.description, url: meta.url, author: { '@id': person['@id'] },
        mainEntityOfPage: { '@id': page['@id'] }, inLanguage: 'en' });
    }
    return { '@context': 'https://schema.org', '@graph': graph };
  }

  function render(key, slug) {
    if (key === 'home') return `<main class="home"><h1 class="ben">${escape(SITE.home.wordmark)}</h1><p class="home-summary">${escape(SITE.home.summary)}</p></main>`;
    if (key === 'about') return `<main class="about"><div><h1>${escape(SITE.about.h1)}</h1>${SITE.about.bodyHtml}</div></main>`;
    if (key === 'work') return `<main class="scroll work"><div><h1>${escape(SITE.work.h1)}</h1>${SITE.work.sections.map((section, index) => `
      <section class="work-group" aria-labelledby="work-group-${index}"><h2 id="work-group-${index}">${escape(section.label)}</h2><ul class="work-list">${section.entries.map(entry => `
        <li><p><strong class="work-name">${entry.linkHref ? `<a href="${escape(entry.linkHref)}">${escape(entry.name)}</a>` : escape(entry.name)}</strong> — ${escape(entry.body)}</p></li>`).join('')}</ul></section>`).join('')}</div></main>`;
    if (key === 'blog') return `<main class="blog"><div><h1>${escape(SITE.blog.h1)}</h1><ul>
      <li><span class="category">Writing</span><a class="title" href="/blog/">Read the blog</a></li>
      <li><span class="category">Ideas</span><a class="title" href="/garden/">Explore the garden</a></li>
      <li><span class="category">Listening</span><a class="title" href="/reviews/music/">Music reviews</a></li></ul></div></main>`;
    if (key === 'socials') return `<main class="socials"><div><h1>${escape(SITE.socials.h1)}</h1><ul>${SITE.socials.items.map(item => `
      <li><a href="${escape(item.href)}">${escape(item.name)} <span class="handle">${escape(item.handle)}</span></a></li>`).join('')}</ul><div class="signoff">© ${escape(SITE.name)}</div></div></main>`;
    if (key === 'post' && SITE.posts[slug]) {
      const post = SITE.posts[slug];
      return `<main class="scroll post"><article><h1 class="title">${escape(post.title)}</h1><p class="dek">${escape(post.dek)}</p><div class="body">${post.bodyHtml}</div><div class="signoff">${escape(post.signoff)}</div></article></main>`;
    }
    return '<main class="about"><div><h1>not found</h1><p>This page could not be found. <a href="/">Return home</a>.</p></div></main>';
  }

  const isLivePath = pathname => /^\/(?:blog|post|garden)(?:\/|$)/.test(pathname) || /^\/reviews\/music(?:\/|$)/.test(pathname);
  window.Portfolio = { keys, path, route, metadata, structuredData, render, escape, isLivePath };
})();
