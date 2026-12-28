(function () {
  const mount = document.getElementById('page');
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
    const entry = { request, ready: false, expires: Date.now() + 30_000 };
    views.set(path, entry);
    if (views.size > 6) views.delete(views.keys().next().value);
    function discard() {
      if (views.get(path) === entry) views.delete(path);
    }
    request.then(data => {
      if (data.ok) entry.ready = true;
      else discard();
    }, discard);
    return entry;
  }

  function requestView(path, priority = 'auto') {
    const cached = views.get(path);
    if (cached && cached.expires > Date.now()) return cached;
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

  // Start the index alongside the textures and fonts, even on a slow first visit.
  if (Portfolio.keys.includes(document.body.dataset.page) && document.body.dataset.page !== 'blog') {
    prefetch('/blog/');
  }

  async function fillBlog(entries, request) {
    const data = await request.catch(() => null);
    if (!mount.contains(entries)) return;
    const list = data?.ok && data.main.querySelector('.entries');
    if (list) {
      entries.replaceChildren(...list.cloneNode(true).childNodes);
      prefetchFirstPost();
    } else {
      entries.innerHTML = Portfolio.state('unavailable');
    }
    updateScrollCue();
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
    // the cover and sheet already scroll together.
    window.addEventListener('wheel', event => {
      if (event.ctrlKey || reader.contains(event.target) || reader.clientHeight >= reader.scrollHeight) return;
      const cover = event.target.closest('.post header');
      if (cover && cover.scrollHeight > cover.clientHeight) return;
      const unit = event.deltaMode === 1 ? 24 : event.deltaMode === 2 ? reader.clientHeight : 1;
      reader.scrollBy(0, event.deltaY * unit);
    }, { passive: true, signal });
    reader.closest('main').addEventListener('scroll', updateSheetShadow, { passive: true, signal });
    const resized = new ResizeObserver(updateSheetShadow);
    resized.observe(reader);
    signal.addEventListener('abort', () => resized.disconnect());
  }

  // On phones the page scroller cuts the sheet's shadow off in a hard line.
  // The template casts the rest beyond its edges. Below, from wherever the
  // sheet's bottom currently sits, once a cut sheet's rounded corners are
  // clear of its top cap. Above, deepening over the first 200px that the
  // sheet scrolls under the top edge.
  const sheetShadow = { main: null };
  function updateSheetShadow() {
    const main = mount.firstElementChild;
    const sheet = document.documentElement.classList.contains('full-bleed') && main?.matches('.post') && main.querySelector('.sheet');
    if (!sheet) return;
    // Measure the layout, so the entrance's transform never offsets the shadow.
    let top = -main.scrollTop;
    for (let box = sheet; box && box !== main; box = box.offsetParent) top += box.offsetTop;
    const edge = main.clientHeight;
    const gap = Math.max(0, Math.round(edge - top - sheet.offsetHeight));
    const next = {
      main,
      '--sheet-gap': gap + 'px',
      '--sheet-under': (gap ? gap < 120 : top < edge - 104) ? '1' : '0',
      '--sheet-lift': String(Math.round(Math.min(1, Math.max(0, -top / 200)) * 50) / 50),
    };
    for (const name of ['--sheet-gap', '--sheet-under', '--sheet-lift']) {
      if (sheetShadow.main !== main || sheetShadow[name] !== next[name]) main.style.setProperty(name, next[name]);
    }
    Object.assign(sheetShadow, next);
  }

  // Tabs can't use a web font, so swap in Unicode's math italic letters. The
  // served HTML and social metadata keep plain text. Unicode encodes the
  // italic h separately, as the Planck constant.
  function setTabTitle(title) {
    document.title = title.replace(/[a-z]/gi, letter => letter === 'h' ? '\u210e' :
      String.fromCodePoint(letter.charCodeAt(0) + (letter < 'a' ? 0x1d3f3 : 0x1d3ed)));
  }

  function updateMetadata(key, data) {
    const meta = data?.meta ?? Portfolio.metadata(key);
    setTabTitle(meta.title);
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
    // Measure the content column, excluding the page's trailing padding.
    const visible = scroller && scroller.firstElementChild.getBoundingClientRect().bottom >
      scroller.getBoundingClientRect().bottom + 1;
    const cue = document.getElementById('scroll-cue');
    if (visible && cue.hidden) {
      cue.hidden = false;
      // Resolve the resting style first so the first reveal still fades in.
      cue.getBoundingClientRect();
    }
    cue.classList.toggle('visible', !!visible);
  }

  let dotTarget;
  const dot = document.createElement('span');
  dot.className = 'rail-dot';
  dot.setAttribute('aria-hidden', 'true');

  // Position the dot before inserting it, including on return from a post.
  function pointTo(link, animate = true) {
    dotTarget = link;
    dot.hidden = !link;
    if (!link) return;
    const x = link.offsetLeft + (compact.matches ? link.offsetWidth / 2 : -6);
    const y = link.offsetTop + (compact.matches ? link.offsetHeight + 1 : link.offsetHeight / 2);
    const transform = `translate(${x}px, ${y}px)`;
    if (dot.style.transform === transform) return;
    dot.style.transform = transform;
    // Layout changes should never send the dot flying between rail orientations.
    if (!animate) dot.getAnimations().forEach(animation => animation.finish());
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
        link.addEventListener('focus', () => pointTo(link));
        link.addEventListener('blur', event => {
          if (!rail.contains(event.relatedTarget)) pointToCurrent();
        });
      }
    }
    pointToCurrent();
    if (!dot.isConnected) {
      // Crossing a gap between links should not briefly reverse the glide.
      rail.addEventListener('pointerleave', event => {
        if (event.pointerType === 'mouse') pointToCurrent();
      });
      rail.append(dot);
    }
  }

  function rewriteExternalLinks() {
    mount.querySelectorAll('a[href]').forEach(function (a) {
      const href = a.getAttribute('href');
      if (!href || !/^https?:/.test(href)) return;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.setAttribute('aria-description', 'Opens in a new tab');
    });
  }

  function position() {
    return {
      offset: mount.querySelector('main')?.scrollTop ?? 0,
      reader: mount.querySelector('.reader')?.scrollTop ?? 0,
      y: document.documentElement.classList.contains('full-bleed') ? 0 : window.scrollY,
    };
  }

  function restorePosition(saved) {
    if (saved) {
      mount.firstElementChild.scrollTop = saved.offset;
      const reader = mount.querySelector('.reader');
      if (reader) reader.scrollTop = saved.reader;
    }
    if (!document.documentElement.classList.contains('full-bleed')) window.scrollTo(0, saved?.y ?? 0);
  }

  function show(key, main, { initial = false, data, restore } = {}) {
    // Direct loads animate in the template. Keep restored reading positions
    // and in-page targets still, including during the outgoing fade.
    const scrolled = restore?.reader || restore?.y || restore?.offset;
    const animate = !initial && !scrolled && !location.hash && pageMotion.enabled();
    if (animate) pageMotion.leave(mount.firstElementChild);
    else if (!initial) pageMotion.settle();
    readerEvents?.abort();
    const post = key === 'post';
    const nav = document.getElementById('primary-nav');
    if (post) nav?.remove();
    else if (!nav) mount.insertAdjacentHTML('beforebegin', Portfolio.navigation(key));
    document.body.dataset.page = key;
    updateRailCurrent(key);
    if (initial) setTabTitle(document.title);
    else updateMetadata(key, data);

    if (!initial) applyHeadingInk(main);
    if (main !== mount.firstElementChild) mount.replaceChildren(main);
    if (post) connectReader(main.querySelector('.reader'));
    if (main.matches('.scroll')) main.addEventListener('scroll', updateScrollCue, { passive: true });
    if (animate) pageMotion.enter(main);
    rewriteExternalLinks();
    if (key === 'blog') prefetchFirstPost();
    if (key === 'post') prefetch('/blog/');
    if (!initial) {
      syncFullBleed();
      restorePosition(restore);
      main.tabIndex = -1;
      main.focus({ preventScroll: true });
      if (location.hash && !restore) document.getElementById(location.hash.slice(1))?.scrollIntoView();
    }
    updateScrollCue();
    updateSheetShadow();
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
      let loadingIndex;
      if (key === 'post' || key === 'blog') {
        mount.setAttribute('aria-busy', 'true');
        const view = requestView(url.pathname + url.search);
        // The first index has local markup and metadata. Mount it on tap,
        // keeping the full response path for warm views and scroll restoration.
        if (key === 'blog' && !url.search && mode === 'push' && !view.ready) {
          loadingIndex = view.request;
        } else {
          data = await view.request;
          if (pending !== navigation) return;
          const destination = new URL(data.destination);
          destination.hash = url.hash;
          url = destination;
          key = data.key;
        }
      }
      // Retrying the same index should leave Back pointing at the previous page.
      if (mode === 'push' && !(loadingIndex && current === '/blog/')) {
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
      if (loadingIndex) await fillBlog(mount.querySelector('.blog .entries'), loadingIndex);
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
      if (positions.has(activeId)) restorePosition(positions.get(activeId));
      return;
    }
    navigate(new URL(location.href), 'pop');
  });
  window.addEventListener('hashchange', migrateHash);
  function refreshLayout() {
    pointTo(dotTarget, false);
    updateScrollCue();
    updateSheetShadow();
  }
  window.addEventListener('resize', refreshLayout);
  window.addEventListener('orientationchange', refreshLayout);
  document.fonts.addEventListener('loadingdone', refreshLayout);
  // Realign as each face arrives. The event above waits for the slowest one.
  for (const face of document.fonts) face.loaded.then(refreshLayout, () => {});
  window.addEventListener('load', async () => {
    // Load can fire before fonts.ready resolves. Starting another face
    // then would extend the initial wait with a speculative download.
    await initialReveal;
    const warm = fonts => Promise.allSettled(fonts.map(font => document.fonts.load(font)));
    const shared = warm(['1em Newsreader', '1em "JetBrains Mono"']);
    if (document.body.dataset.page === 'home') shared.then(() => warm(['italic 1em Newsreader']));
    document.fonts.ready.then(refreshLayout);

    // Keep telemetry off the initial render path. Web Analytics tracks
    // history changes itself, so don't send page views from show().
    if (location.origin === window.SITE.url) {
      for (const name of ['speed-insights', 'insights']) {
        const script = document.createElement('script');
        script.src = '/_vercel/' + name + '/script.js';
        script.fetchPriority = 'low';
        document.head.append(script);
      }
    }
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
