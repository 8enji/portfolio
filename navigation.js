(function () {
  const mount = document.getElementById('page');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const cs = getComputedStyle(document.documentElement);
  const DUR_MS = parseFloat(cs.getPropertyValue('--dur'));
  const EASE   = cs.getPropertyValue('--ease').trim();
  const aboutFonts = ['1em Newsreader', 'italic 1em Newsreader'];
  const mobile = window.matchMedia('(max-width: 1023px)');
  const accept = 'application/vnd.bencharest.page+json';
  let pending;
  let blogObserver;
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

  // Share the request, never a mounted DOM tree. The mobile stack moves
  // children out of <main>, so every consumer needs its own copy.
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

  // Passive scrolling and explicit navigation share the same list request.
  async function loadBlog(entries) {
    try {
      const { main } = await requestView('/blog/');
      const list = main.querySelector('.entries');
      if (!list) throw new Error('Missing blog list');
      if (!entries.isConnected) return;
      entries.replaceWith(list.cloneNode(true));
      if (document.body.dataset.page === 'blog') prefetchFirstPost();
    } catch {
      if (entries.hasAttribute('aria-live')) {
        entries.innerHTML = '<p>Posts are temporarily unavailable. <a href="/blog/">Try again</a>.</p>';
      }
    }
  }

  function observeBlog() {
    blogObserver?.disconnect();
    const entries = mount.querySelector('.blog .entries[aria-live]');
    if (!entries) return;
    blogObserver = new IntersectionObserver(([entry], observer) => {
      if (!entry.isIntersecting || !entries.isConnected) return;
      observer.disconnect();
      loadBlog(entries);
    }, { rootMargin: '300px 0px' });
    blogObserver.observe(entries);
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

  function isMobile() {
    return mobile.matches;
  }

  function updateScrollCue() {
    const scroller = mount.querySelector('.scroll');
    document.getElementById('scroll-cue').hidden = isMobile() || !scroller ||
      scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;
  }

  // Compose all five primary routes into one stack. Each section gets:
  //   - id matching the route key (used by scroll-spy + scrollIntoView)
  //   - className from the per-route renderer (preserves .home/.scroll/etc.)
  //   - innerHTML from the per-route renderer
  // We strip the outer <main> the renderer produces and re-wrap as <section>.
  const STACK_KEYS = Portfolio.keys;

  function buildStack(blog) {
    const stack = document.createElement('main');
    stack.className = 'stack';
    STACK_KEYS.forEach(function (key) {
      const rendered = key === 'blog' && blog ? blog : parseMain(Portfolio.render(key));
      const sec = document.createElement('section');
      sec.id = key;
      sec.className = rendered.className;
      sec.append(...rendered.childNodes);
      if (key !== 'home') {
        const heading = sec.querySelector('h1');
        const h2 = document.createElement('h2');
        h2.className = 'section-title';
        h2.textContent = heading.textContent;
        heading.replaceWith(h2);
        sec.querySelectorAll('.work-group h2').forEach(function (heading) {
          const h3 = document.createElement('h3');
          h3.id = heading.id;
          h3.textContent = heading.textContent;
          heading.replaceWith(h3);
        });
      }
      stack.appendChild(sec);
    });
    return stack;
  }

  function updateRailCurrent(active) {
    document.querySelectorAll('.rail a').forEach(function (a) {
      const isActive = a.dataset.route === active;
      a.classList.toggle('current', isActive);
      if (isActive) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  }

  function rewriteExternalLinks() {
    mount.querySelectorAll('a[href]').forEach(function (a) {
      const href = a.getAttribute('href');
      if (!href || !/^https?:/.test(href)) return;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    });
  }

  // We drive the stack scroller directly instead of scrollIntoView —
  // scrollIntoView's smooth behavior on a non-root container is flaky
  // across browsers (e.g. Chrome silently no-ops some adjacent jumps).
  // Suppress scroll-spy while a smooth scroll is in flight: the spy and
  // show() both write to the active rail link, and the spy fires for
  // every section the slab crosses during the animation — left
  // unsuppressed it can overwrite the destination set by show().
  function scrollToSection(key, opts) {
    const target = document.getElementById(key);
    const stack = mount.querySelector('.stack');
    if (!target || !stack) return;
    const instant = reduceMotion.matches || (opts && opts.instant);
    const top = Math.min(target.offsetTop, stack.scrollHeight - stack.clientHeight);
    spyLock = !instant && Math.abs(stack.scrollTop - top) >= 1;
    stack.scrollTo({ top, behavior: instant ? 'instant' : 'smooth' });
  }

  let scrollSpy = null;
  let spyLock = false;

  // Section becomes "active" when its top crosses the middle of the
  // viewport. rootMargin of `-50% 0px -49% 0px` creates a ~1%-tall
  // slab at the vertical midpoint; exactly one section intersects it
  // at any scroll position, which makes the transition unambiguous.
  function attachScrollSpy() {
    if (scrollSpy) scrollSpy.disconnect();
    // The .stack is now a contained scroll container (fixed inset:0 on
    // Mobile), so the IO root must be the .stack — not the document
    // viewport, which doesn't scroll.
    const stackEl = mount.querySelector('.stack');
    if (!stackEl) return;
    scrollSpy = new IntersectionObserver(function (entries) {
      if (spyLock || pending || !stackEl.isConnected) return;
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        const key = entry.target.id;
        updateRailCurrent(key);
        // Scrolling keeps the address and metadata aligned with the section.
        const pathname = Portfolio.path(key);
        if (location.pathname !== pathname) {
          history.replaceState(history.state, '', pathname);
          current = pathname;
          document.body.dataset.page = key;
          updateMetadata(key);
          if (key === 'blog') prefetchFirstPost();
        }
      });
    }, { root: stackEl, rootMargin: '-50% 0px -49% 0px', threshold: 0 });
    function observeSections() {
      for (const section of stackEl.children) scrollSpy.observe(section);
    }
    function resumeScrollSpy() {
      if (!spyLock || !stackEl.isConnected) return;
      spyLock = false;
      // Recheck the visible section even if a gesture interrupted the jump.
      scrollSpy.disconnect();
      observeSections();
    }
    if ('onscrollend' in stackEl) {
      stackEl.addEventListener('scrollend', resumeScrollSpy);
    } else {
      // Older browsers report only the individual scroll events.
      let timer;
      stackEl.addEventListener('scroll', () => {
        if (!spyLock) return;
        clearTimeout(timer);
        timer = setTimeout(resumeScrollSpy, 100);
      });
    }
    observeSections();
  }

  function position() {
    const stack = mount.querySelector('.stack');
    const section = stack && document.getElementById(document.body.dataset.page);
    return {
      // During a smooth jump the stack can still be several sections away.
      offset: section ? Math.max(0, Math.min(stack.scrollTop - section.offsetTop,
        section.offsetHeight - stack.clientHeight)) : mount.querySelector('.scroll, .reader')?.scrollTop,
      y: window.scrollY,
    };
  }

  function restorePosition(saved) {
    if (!saved) return;
    const stack = mount.querySelector('.stack');
    if (stack) {
      const section = document.getElementById(document.body.dataset.page);
      stack.scrollTo({ top: section.offsetTop + (saved.offset ?? 0), behavior: 'instant' });
    } else {
      mount.querySelector('.scroll, .reader')?.scrollTo({ top: saved.offset ?? 0, behavior: 'instant' });
    }
    window.scrollTo(0, saved.y);
  }

  function show(key, main, { initial = false, data, restore } = {}) {
    readerEvents?.abort();
    const post = key === 'post';
    const stacked = isMobile() && Portfolio.keys.includes(key) && !(key === 'blog' && location.search);
    const nav = document.getElementById('primary-nav');
    if (post) nav?.remove();
    else if (!nav) mount.insertAdjacentHTML('beforebegin', Portfolio.navigation(key));
    document.body.dataset.page = key;
    updateRailCurrent(key);
    if (!initial) updateMetadata(key, data);

    let focus;
    if (stacked) {
      let stack = mount.querySelector('.stack');
      const justMounted = !stack;
      const blog = key === 'blog';
      if (!stack) {
        stack = buildStack(blog ? main : null);
        mount.replaceChildren(stack);
        attachScrollSpy();
        observeBlog();
      } else if (blog) {
        blogObserver?.disconnect();
        const entries = stack.querySelector('.blog .entries');
        if (data) entries.replaceWith(main.querySelector('.entries'));
        else loadBlog(entries);
      }
      focus = document.getElementById(key);
      scrollToSection(key, { instant: initial || justMounted || !!restore });
    } else {
      scrollSpy?.disconnect();
      blogObserver?.disconnect();
      if (!initial && key === 'about' && !aboutFonts.every(font => document.fonts.check(font))) {
        main.classList.add('use-fallback');
      }
      if (main !== mount.firstElementChild) mount.replaceChildren(main);
      if (post) connectReader(main.querySelector('.reader'));
      if (main.querySelector('.entries[aria-live]')) observeBlog();
      if (main.matches('.scroll')) main.addEventListener('scroll', updateScrollCue, { passive: true });
      focus = main;
      if (!initial && !data && !reduceMotion.matches) {
        mount.animate([{ opacity: 0 }, { opacity: 1 }], { duration: DUR_MS, easing: EASE });
      }
    }
    rewriteExternalLinks();
    updateScrollCue();
    if (key === 'blog') prefetchFirstPost();
    if (key === 'post') prefetch('/blog/');
    if (!initial) {
      if (restore) restorePosition(restore);
      else window.scrollTo(0, 0);
      focus.tabIndex = -1;
      focus.focus({ preventScroll: true });
      if (location.hash && !restore) document.getElementById(location.hash.slice(1))?.scrollIntoView();
    }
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
      // The mobile stack already contains Blog. Scroll now and fill in
      // its list independently, without letting a late response navigate.
      const inStack = key === 'blog' && !url.search && mode !== 'pop' && mount.querySelector('.stack');
      if (key === 'post' || (key === 'blog' && !inStack)) {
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
  mobile.addEventListener('change', () => {
    const key = document.body.dataset.page;
    if (!Portfolio.keys.includes(key) || (key === 'blog' && location.search)) return;
    // Reflow the visible page immediately, even during a network request.
    const main = parseMain(Portfolio.render(key));
    if (key === 'blog') main.querySelector('.entries').replaceWith(mount.querySelector('.blog .entries'));
    show(key, main, { initial: true });
  });
  window.addEventListener('resize', updateScrollCue);
  window.addEventListener('load', () => {
    if (Portfolio.keys.includes(document.body.dataset.page) && document.body.dataset.page !== 'blog') {
      prefetch('/blog/');
    }
    // Warm About's fonts on desktop to preserve line breaks on the first visit.
    if (!isMobile() && document.body.dataset.page !== 'post') {
      Promise.allSettled(aboutFonts.map(font => document.fonts.load(font)));
    }
    document.fonts.ready.then(updateScrollCue);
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
