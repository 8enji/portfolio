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
    return { key: 'notfound' };
  }

  // Reuse the build's social image across client-side navigation.
  const previewImage = window.document?.querySelector('meta[property="og:image"]')?.content;
  function metadata(key, slug, post, image = previewImage) {
    const missing = key === 'notfound';
    return {
      title: missing ? SITE.name + ' - Not Found' : post ? post.title + ' — ' + SITE.name : SITE.titles[key],
      description: missing ? 'The requested page could not be found.' : post ?
        (post.summary || SITE.descriptions.blog) : SITE.descriptions[key],
      url: SITE.url + (missing ? '/404.html' : path(key, slug)),
      type: post ? 'article' : 'website',
      robots: missing ? 'noindex, follow' : 'index, follow',
      image
    };
  }

  function structuredData(key, slug, post, meta = metadata(key, slug, post)) {
    const person = {
      '@type': 'Person', '@id': SITE.url + '/#person', name: SITE.name,
      alternateName: SITE.profile.alternateName,
      url: SITE.url + path('about'), jobTitle: SITE.profile.jobTitle,
      worksFor: { '@type': 'Organization', name: SITE.profile.employer },
      alumniOf: { '@type': 'CollegeOrUniversity', name: SITE.profile.school },
      knowsAbout: SITE.profile.topics,
      sameAs: SITE.socials.items.filter(item => /LinkedIn|GitHub|Twitter/.test(item.name)).map(item => item.href)
    };
    const page = {
      '@type': key === 'about' ? 'ProfilePage' : key === 'socials' ? 'ContactPage' : 'WebPage',
      '@id': meta.url + '#webpage', url: meta.url, name: meta.title,
      description: meta.description, inLanguage: 'en',
      isPartOf: { '@id': SITE.url + '/#website' }, about: { '@id': person['@id'] }
    };
    if (key === 'home' || key === 'about') page.mainEntity = { '@id': person['@id'] };
    const graph = [person, {
      '@type': 'WebSite', '@id': SITE.url + '/#website', url: SITE.url + '/',
      name: SITE.name, inLanguage: 'en', author: { '@id': person['@id'] }
    }, page];
    if (post?.publishedAt) {
      graph.push({ '@type': 'BlogPosting', headline: post.title,
        dateCreated: post.metadata?.writtenOn, datePublished: post.publishedAt,
        dateModified: post.updatedAt > post.publishedAt ? post.updatedAt : undefined, image: meta.image,
        description: meta.description, url: meta.url, author: { '@id': person['@id'] },
        mainEntityOfPage: { '@id': page['@id'] }, inLanguage: 'en' });
    }
    return { '@context': 'https://schema.org', '@graph': graph };
  }

  function navigation(key) {
    return `<nav id="primary-nav" class="rail" aria-label="Primary">\n${keys.map(item =>
      `  <a href="${path(item)}" data-route="${item}"${item === key ? ' class="current" aria-current="page"' : ''}>${item[0].toUpperCase() + item.slice(1)}</a>`
    ).join('\n')}\n</nav>`;
  }

  function state(key) {
    const { label, message, action, to } = SITE.states[key];
    return `<div class="state" data-state="${escape(key)}"><p class="status">${escape(label)}</p><p>${escape(message)}</p>${action ?
      `<p class="action"><a href="${path(to)}">${escape(action)}</a></p>` : ''}</div>`;
  }

  function blogPage(entries) {
    return `<main class="scroll blog"><div><h1>${escape(SITE.blog.h1)}</h1><div class="entries" aria-live="polite">${entries}</div></div></main>`;
  }

  function render(key, slug) {
    if (key === 'home') {
      const lines = SITE.home.wordmark.split('\n').map(escape);
      return `<main class="home"><h1 class="ben" aria-label="${lines.join(' ')}">${lines.map(line => `<span>${line}</span>`).join(' ')}</h1></main>`;
    }
    if (key === 'about') return `<main class="scroll about"><div class="about-copy"><h1>${escape(SITE.about.h1)}</h1>${SITE.about.bodyHtml}</div></main>`;
    if (key === 'work') return `<main class="scroll work"><div><h1>${escape(SITE.work.h1)}</h1>${SITE.work.sections.map((section, index) => `
      <section class="work-group" aria-labelledby="work-group-${index}"><h2 id="work-group-${index}">${escape(section.label)}</h2><ul class="work-list">${section.entries.map(entry => `
        <li><p><strong class="work-name">${entry.linkHref ? `<a href="${escape(entry.linkHref)}">${escape(entry.name)}</a>` : escape(entry.name)}</strong> — ${escape(entry.body)}</p></li>`).join('')}</ul></section>`).join('')}</div></main>`;
    if (key === 'blog') return blogPage(state('loading'));
    if (key === 'socials') return `<main class="scroll socials"><div><h1>${escape(SITE.socials.h1)}</h1><ul>${SITE.socials.items.map(item => `
      <li><a href="${escape(item.href)}"><span class="platform">${escape(item.name)}</span> <span class="handle">${escape(item.handle)}</span></a></li>`).join('')}</ul></div></main>`;
    return `<main class="scroll about"><div><h1>not found</h1>${state('notfound')}</div></main>`;
  }

  window.Portfolio = { keys, path, route, metadata, structuredData, navigation, render, state, blogPage, escape };
})();
