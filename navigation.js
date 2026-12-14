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

  async function fetchView(url, signal) {
    const response = await fetch(url, { headers: { Accept: accept }, cache: 'no-store', signal });
    const destination = new URL(response.url);
    if (destination.origin !== location.origin || !response.headers.get('content-type')?.startsWith('application/json')) {
      throw new Error('Expected a local page');
    }
    const data = await response.json();
    const main = parseMain(data.main);
    if (!main?.matches('main') || !data.meta || !data.structuredData) throw new Error('Invalid page');
    return { ...data, main, destination };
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

  // Passive scrolling into the mobile list should not wake the database
  // until the section is close. Explicit navigations fetch their own view.
  function observeBlog() {
    blogObserver?.disconnect();
    const entries = mount.querySelector('.blog .entries[aria-live]');
    if (!entries) return;
    blogObserver = new IntersectionObserver(async ([entry], observer) => {
      if (!entry.isIntersecting || !entries.isConnected) return;
      observer.disconnect();
      try {
        const { main } = await fetchView('/blog/');
        const list = main.querySelector('.entries');
        if (!list) throw new Error('Missing blog list');
        entries.replaceWith(list);
      } catch {
        entries.innerHTML = '<p>Posts are temporarily unavailable. <a href="/blog/">Try again</a>.</p>';
      }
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

  // Jump directly to Blog so a tap need not scroll through the entire stack.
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
    clearTimeout(spyUnlockTimer);
    spyLock = false;
    if (!instant) {
      spyLock = true;
      spyUnlockTimer = setTimeout(function () { spyLock = false; }, 1500);
    }
    stack.scrollTo({
      top: target.offsetTop,
      behavior: instant ? 'instant' : 'smooth',
    });
  }

  let scrollSpy = null;
  let spyLock = false;
  let spyUnlockTimer = 0;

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
        }
      });
    }, { root: stackEl, rootMargin: '-50% 0px -49% 0px', threshold: 0 });
    STACK_KEYS.forEach(function (key) {
      const el = document.getElementById(key);
      if (el) scrollSpy.observe(el);
    });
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
      const blog = key === 'blog';
      if (!stack) {
        stack = buildStack(blog ? main : null);
        mount.replaceChildren(stack);
        attachScrollSpy();
        observeBlog();
      } else if (blog) {
        blogObserver?.disconnect();
        stack.querySelector('.blog .entries').replaceWith(main.querySelector('.entries'));
      }
      focus = document.getElementById(key);
      scrollToSection(key, { instant: initial || blog || !!restore });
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
    pending?.abort();
    const controller = new AbortController();
    pending = controller;
    try {
      let key = route(url);
      let data;
      if (key === 'post' || key === 'blog') {
        mount.setAttribute('aria-busy', 'true');
        data = await fetchView(url, controller.signal);
        if (controller.signal.aborted) return;
        data.destination.hash = url.hash;
        url = data.destination;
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
      show(key, data?.main ?? parseMain(Portfolio.render(key)), { data, restore });
    } catch {
      // Ordinary links and the complete server response remain the fallback.
      if (!controller.signal.aborted) location.assign(url);
    } finally {
      if (pending === controller) {
        pending = null;
        mount.removeAttribute('aria-busy');
      }
    }
  }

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
      pending?.abort();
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
    // The nonblocking font stylesheet is now active. Warm About on desktop
    // so its first visit can keep the intended line breaks.
    if (!isMobile() && document.body.dataset.page !== 'post') {
      Promise.allSettled(aboutFonts.map(font => document.fonts.load(font)));
    }
    document.fonts.ready.then(updateScrollCue);
  });
  if (!migrateHash()) show(document.body.dataset.page, mount.firstElementChild, { initial: true });
})();
