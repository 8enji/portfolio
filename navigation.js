(function () {
  const mount = document.getElementById('page');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const compact = window.matchMedia('(max-width: 1023px), (max-height: 600px)');
  const ease = getComputedStyle(document.documentElement).getPropertyValue('--enter-ease').trim();
  const aboutFonts = ['1em Newsreader', 'italic 1em Newsreader'];
  const accept = 'application/vnd.bencharest.page+json';
  let pending;
  let readerEvents;

  // Resolve relative links and images only once the destination URL is current.
  function parseMain(html) {
    const template = document.createElement('template');
    template.innerHTML = html;
    return template.content.firstElementChild;
  }

  async function fetchView(url, priority) {
    const response = await fetch(url, { headers: { Accept: accept }, cache: 'no-store', priority });
    const destination = new URL(response.url);
    if (destination.origin !== location.origin || !response.headers.get('content-type')?.startsWith('application/json')) {
      throw new Error('Expected a local page');
    }
    const data = await response.json();
    const main = parseMain(data.main);
    if (!main?.matches('main') || !data.meta || !data.structuredData) throw new Error('Invalid page');
    return { ...data, main, destination, ok: response.ok };
  }

  // Share the request, never a mounted DOM tree.
  const views = new Map();
  function rememberView(path, request) {
    const entry = { request, expires: Date.now() + 30_000 };
    views.set(path, entry);
    if (views.size > 6) views.delete(views.keys().next().value);
    function discard() {
      if (views.get(path) === entry) views.delete(path);
    }
    request.then(data => { if (!data.ok) discard(); }, discard);
    return request;
  }

  function requestView(path, priority = 'auto') {
    const cached = views.get(path);
    if (cached && cached.expires > Date.now()) return cached.request;
    return rememberView(path, fetchView(path, priority));
  }

  function prefetch(path) {
    const connection = navigator.connection;
    if (!path || document.hidden || connection?.saveData || connection?.effectiveType?.includes('2g')) return;
    requestView(path, 'low');
  }

  function prefetchFirstPost() {
    prefetch(mount.querySelector('.blog .entries a.title')?.getAttribute('href'));
  }

  function connectReader(reader) {
    readerEvents = new AbortController();
    const { signal } = readerEvents;
    // Keep keyboard scrolling available before the reader receives focus.
    window.addEventListener('keydown', event => {
      if ((event.target !== document.body && event.target !== reader.closest('main')) || event.altKey || event.ctrlKey || event.metaKey ||
          reader.clientHeight >= reader.scrollHeight) return;
      const page = reader.clientHeight - 70;
      const delta = { ArrowDown: 48, ArrowUp: -48, PageDown: page, PageUp: -page,
        Home: -reader.scrollHeight, End: reader.scrollHeight, ' ': event.shiftKey ? -page : page };
      if (Object.hasOwn(delta, event.key)) {
        event.preventDefault();
        reader.scrollBy(0, delta[event.key]);
      }
    }, { signal });
    // Allow scrolling over the cover as well as the sheet. On mobile
    // the document owns scrolling and no forwarding is needed.
    window.addEventListener('wheel', event => {
      if (event.ctrlKey || reader.contains(event.target) || reader.clientHeight >= reader.scrollHeight) return;
      const cover = event.target.closest('.post header');
      if (cover && cover.scrollHeight > cover.clientHeight) return;
      const unit = event.deltaMode === 1 ? 24 : event.deltaMode === 2 ? reader.clientHeight : 1;
      reader.scrollBy(0, event.deltaY * unit);
    }, { passive: true, signal });
  }

  function updateMetadata(key, data) {
    const meta = data?.meta ?? Portfolio.metadata(key);
    document.title = meta.title;
    document.querySelector('link[rel="canonical"]').href = meta.url;
    ['description', 'robots'].forEach(name => {
      document.querySelector('meta[name="' + name + '"]').content = meta[name];
    });
    ['title', 'description', 'url', 'type', 'image'].forEach(name => {
      document.querySelector('meta[property="og:' + name + '"]').content = meta[name];
    });
    ['title', 'description', 'image'].forEach(name => {
      document.querySelector('meta[name="twitter:' + name + '"]').content = meta[name];
    });
    document.getElementById('structured-data').textContent = JSON.stringify(data?.structuredData ?? Portfolio.structuredData(key));
  }

  function updateScrollCue() {
    const scroller = mount.querySelector('.scroll');
    document.getElementById('scroll-cue').hidden = compact.matches || !scroller ||
      scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;
  }

  const entrances = [];
  function settleEntrances() {
    for (const animation of entrances) animation.cancel();
    entrances.length = 0;
  }

  function enter(main, initial) {
    if (reduceMotion.matches || document.body.classList.contains('keyboard')) return;
    // Move the reading sheet as one surface, keeping the back arrow stationary.
    const items = main.matches('.post')
      ? main.querySelectorAll('header > .category, header > .title, header > .dek, article > .sheet')
      : main.querySelectorAll('.ben span, h1:not(.ben), p, .work-group h2, .entries li, .socials li, .signoff');
    const duration = initial ? 600 : 320;
    const stagger = initial ? 65 : 32;
    const visible = Array.from(items).filter(item => item.getClientRects().length);
    for (const [index, item] of visible.entries()) {
      let transform = 'translateX(-.17em)';
      if (item.matches('.sheet')) {
        transform = compact.matches ? 'translateY(14px)' : 'translateX(14px)';
      }
      entrances.push(item.animate([
        { opacity: 0, transform },
        { opacity: 1, transform: 'none' },
      ], { duration, delay: Math.min(index, 5) * stagger, easing: ease, fill: 'backwards' }));
    }
  }

  window.addEventListener('keydown', () => {
    document.body.classList.add('keyboard');
    settleEntrances();
  });
  function usePointer() {
    document.body.classList.remove('keyboard');
  }
  window.addEventListener('pointerdown', usePointer);
  window.addEventListener('pointermove', usePointer);
  reduceMotion.addEventListener('change', settleEntrances);

  let dotTarget;
  const dot = document.createElement('span');
  dot.className = 'rail-dot';
  dot.setAttribute('aria-hidden', 'true');

  // Layout offsets exclude the link's hover transform. Set the initial
  // position before inserting the dot, including on return from a post.
  function pointTo(link) {
    dotTarget = link;
    dot.hidden = !link;
    if (!link) return;
    const x = link.offsetLeft + (compact.matches ? link.offsetWidth / 2 : -6);
    const y = link.offsetTop + (compact.matches ? link.offsetHeight + 1 : link.offsetHeight / 2);
    dot.style.transform = `translate(${x}px, ${y}px)`;
  }

  function pointToCurrent() {
    pointTo(document.querySelector('.rail a[aria-current="page"]'));
  }

  function updateRailCurrent(active) {
    const rail = document.getElementById('primary-nav');
    if (!rail) {
      dotTarget = null;
      return;
    }
    for (const link of rail.querySelectorAll('a')) {
      const isActive = link.dataset.route === active;
      link.classList.toggle('current', isActive);
      if (isActive) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
      if (!dot.isConnected) {
        link.addEventListener('pointerenter', event => {
          if (event.pointerType === 'mouse') pointTo(link);
        });
        link.addEventListener('pointerleave', pointToCurrent);
        link.addEventListener('focus', () => pointTo(link));
        link.addEventListener('blur', pointToCurrent);
      }
    }
    pointToCurrent();
    if (!dot.isConnected) rail.append(dot);
  }

  function rewriteExternalLinks() {
    mount.querySelectorAll('a[href]').forEach(function (a) {
      const href = a.getAttribute('href');
      if (!href || !/^https?:/.test(href)) return;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    });
  }

  function position() {
    return {
      offset: mount.querySelector('main')?.scrollTop ?? 0,
      reader: mount.querySelector('.reader')?.scrollTop ?? 0,
      y: window.scrollY,
    };
  }

  function restorePosition(saved) {
    if (!saved) return;
    mount.firstElementChild.scrollTop = saved.offset;
    const reader = mount.querySelector('.reader');
    if (reader) reader.scrollTop = saved.reader;
    window.scrollTo(0, saved.y);
  }

  function show(key, main, { initial = false, data, restore } = {}) {
    settleEntrances();
    readerEvents?.abort();
    const post = key === 'post';
    const nav = document.getElementById('primary-nav');
    if (post) nav?.remove();
    else if (!nav) mount.insertAdjacentHTML('beforebegin', Portfolio.navigation(key));
    document.body.dataset.page = key;
    updateRailCurrent(key);
    if (!initial) updateMetadata(key, data);

    if (!initial && !compact.matches && key === 'about' && !aboutFonts.every(font => document.fonts.check(font))) {
      main.classList.add('use-fallback');
    }
    if (main !== mount.firstElementChild) mount.replaceChildren(main);
    if (post) connectReader(main.querySelector('.reader'));
    if (main.matches('.scroll')) main.addEventListener('scroll', updateScrollCue, { passive: true });
    // Direct article loads and history restores should be ready to read immediately.
    if (Portfolio.keys.includes(key) || (post && !initial && !restore)) enter(main, initial);
    rewriteExternalLinks();
    if (key === 'blog') prefetchFirstPost();
    if (key === 'post') prefetch('/blog/');
    if (!initial) {
      if (restore) restorePosition(restore);
      else window.scrollTo(0, 0);
      main.tabIndex = -1;
      main.focus({ preventScroll: true });
      if (location.hash && !restore) document.getElementById(location.hash.slice(1))?.scrollIntoView();
    }
    updateScrollCue();
  }

  function route(url) {
    if (/^\/post\/[a-z0-9-]+\/$/.test(url.pathname)) return 'post';
    return Portfolio.route(url.pathname).key;
  }

  // Keep only offsets (never page data) across history traversals. popstate
  // already exposes the destination state, so remember the outgoing ID.
  const positions = new Map();
  let sequence = 0;
  function newId() { return performance.timeOrigin + '-' + ++sequence; }
  let activeId = history.state?.id ?? newId();
  history.replaceState({ id: activeId }, '');
  history.scrollRestoration = 'manual';
  let current = location.pathname + location.search;

  function rememberPosition() {
    positions.set(activeId, position());
    if (positions.size > 50) positions.delete(positions.keys().next().value);
  }

  async function navigate(url, mode = 'push') {
    // Supersede the navigation without aborting a shared request.
    const navigation = {};
    pending = navigation;
    try {
      let key = route(url);
      let data;
      if (key === 'post' || key === 'blog') {
        mount.setAttribute('aria-busy', 'true');
        data = await requestView(url.pathname + url.search);
        if (pending !== navigation) return;
        const destination = new URL(data.destination);
        destination.hash = url.hash;
        url = destination;
        key = data.key;
      }
      if (mode === 'push') {
        rememberPosition();
        activeId = newId();
        history.pushState({ id: activeId }, '', url);
      } else {
        activeId = history.state?.id ?? newId();
        history.replaceState({ id: activeId }, '', url);
      }
      const restore = mode === 'pop' ? positions.get(activeId) : null;
      current = location.pathname + location.search;
      show(key, data?.main.cloneNode(true) ?? parseMain(Portfolio.render(key)), { data, restore });
    } catch {
      // Ordinary links and the complete server response remain the fallback.
      if (pending === navigation) location.assign(url);
    } finally {
      if (pending === navigation) {
        pending = null;
        mount.removeAttribute('aria-busy');
      }
    }
  }

  function prefetchLink(event) {
    const link = event.target.closest('a[href]');
    if (!link || link.origin !== location.origin || link.hash || link.target) return;
    if (link.pathname === '/blog/' || route(link) === 'post') prefetch(link.pathname + link.search);
  }
  document.addEventListener('pointerover', prefetchLink);
  document.addEventListener('focusin', prefetchLink);
  document.addEventListener('pointerdown', prefetchLink);

  document.addEventListener('click', event => {
    const link = event.target.closest('a[href]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
        event.shiftKey || event.altKey || link.target || link.hasAttribute('download')) return;
    const url = new URL(link.href);
    if (url.origin !== location.origin || url.hash || route(url) === 'notfound') return;
    if (url.search && url.pathname !== '/blog/') return;
    event.preventDefault();
    navigate(url);
  });

  function migrateHash() {
    if (!location.hash.startsWith('#/')) return false;
    const { key } = Portfolio.route(location.hash.slice(1));
    navigate(new URL(key === 'notfound' ? '/404.html' : Portfolio.path(key), location.href), 'replace');
    return true;
  }

  window.addEventListener('popstate', () => {
    rememberPosition();
    if (location.hash.startsWith('#/')) return;
    // Native in-page anchors should not reload the article.
    if (current === location.pathname + location.search) {
      pending = null;
      mount.removeAttribute('aria-busy');
      activeId = history.state?.id ?? newId();
      history.replaceState({ id: activeId }, '');
      restorePosition(positions.get(activeId));
      return;
    }
    navigate(new URL(location.href), 'pop');
  });
  window.addEventListener('hashchange', migrateHash);
  function refreshLayout() {
    pointTo(dotTarget);
    updateScrollCue();
  }
  window.addEventListener('resize', refreshLayout);
  window.addEventListener('orientationchange', refreshLayout);
  document.fonts.addEventListener('loadingdone', refreshLayout);
  window.addEventListener('load', () => {
    if (Portfolio.keys.includes(document.body.dataset.page) && document.body.dataset.page !== 'blog') {
      prefetch('/blog/');
    }
    // Warm About's fonts on desktop to preserve line breaks on the first visit.
    if (!compact.matches && document.body.dataset.page !== 'post') {
      Promise.allSettled(aboutFonts.map(font => document.fonts.load(font)));
    }
    document.fonts.ready.then(refreshLayout);
  });
  // Reuse the server-rendered index for the first trip back from an article.
  if (document.body.dataset.page === 'blog' && !location.search) {
    rememberView('/blog/', Promise.resolve({
      key: 'blog', ok: true, destination: new URL(location.href),
      main: mount.firstElementChild.cloneNode(true),
      meta: Portfolio.metadata('blog'), structuredData: Portfolio.structuredData('blog'),
    }));
  }
  if (!migrateHash()) show(document.body.dataset.page, mount.firstElementChild, { initial: true });
})();
