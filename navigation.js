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

  function connectPhotos(reader, signal) {
    const photos = [...reader.querySelectorAll('.photo-row .photo img')];
    if (!photos.length || !window.HTMLDialogElement) return;

    const viewer = document.createElement('dialog');
    viewer.className = 'photo-viewer';
    viewer.setAttribute('aria-label', 'Photo viewer');
    viewer.innerHTML = `
      <img draggable="false" alt="">
      <div class="photo-caption"></div>
      <span role="status" aria-atomic="true"></span>
      <button type="button" aria-label="Close photo viewer" autofocus>
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 5l14 14M5 19L19 5"/></svg>
      </button>
      <button type="button" aria-label="Previous photo" class="previous">
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M15 4l-8 8 8 8"/></svg>
      </button>
      <button type="button" aria-label="Next photo" class="next">
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M9 4l8 8-8 8"/></svg>
      </button>`;
    const image = viewer.querySelector('img');
    const caption = viewer.querySelector('.photo-caption');
    const count = viewer.querySelector('[role=status]');
    const [close, previous, next] = viewer.querySelectorAll('button');
    previous.hidden = next.hidden = photos.length === 1;
    let index;
    let start;

    const connection = navigator.connection;
    const lookAhead = !connection?.saveData && !connection?.effectiveType?.endsWith('2g');
    const upcoming = lookAhead && window.IntersectionObserver && new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        upcoming.unobserve(target);
        target.loading = 'eager';
      }
    }, { root: reader, rootMargin: '1200px 0px' });

    // Keep two full-size photos decoded in the direction of travel. Wait for
    // the selected image first so speculation doesn't slow down opening it.
    const nearby = new Map();
    function discardPreloads(keep = new Set()) {
      for (const [src, preload] of nearby) {
        if (keep.has(src)) continue;
        preload.removeAttribute('src');
        nearby.delete(src);
      }
    }
    let direction;
    image.onload = () => {
      if (!viewer.open || !lookAhead) return;
      const urls = new Set();
      for (let i = 1; i <= Math.min(2, photos.length - 1); i++) {
        const src = photos[(index + i * direction + photos.length) % photos.length].src;
        urls.add(src);
        if (nearby.has(src)) continue;
        const preload = new Image();
        preload.fetchPriority = 'low';
        preload.src = src;
        nearby.set(src, preload);
        preload.decode().catch(() => {});
      }
      discardPreloads(urls);
    };

    function showPhoto(position) {
      direction = viewer.open ? Math.sign(position - index) : 1;
      index = (position + photos.length) % photos.length;
      const photo = photos[index];
      const row = photo.closest('.photo-row');
      image.alt = photo.alt;
      image.src = photo.src;
      count.textContent = (index + 1) + ' / ' + photos.length;
      caption.textContent = [photo.closest('.photo'), row]
        .map(item => item.querySelector(':scope > figcaption')?.textContent)
        .filter(Boolean).join('\n');
    }

    photos.forEach((photo, i) => {
      const trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.setAttribute('aria-haspopup', 'dialog');
      trigger.setAttribute('aria-label', 'View photo ' + (i + 1) + ': ' + photo.alt);
      const media = photo.closest('picture') || photo;
      media.replaceWith(trigger);
      trigger.append(media);
      trigger.addEventListener('click', () => {
        showPhoto(i);
        document.body.append(viewer);
        // Safari can leave the reader focused after a tap. Clear it before
        // the dialog saves focus, leaving keyboard focus on the photo button.
        reader.blur();
        viewer.showModal();
      }, { signal });
    });

    // Leave the initial connection to the lead photo before looking ahead.
    if (upcoming) {
      const observe = () => {
        for (const photo of photos) if (photo.loading === 'lazy') upcoming.observe(photo);
      };
      if (photos[0].complete) observe();
      else {
        photos[0].addEventListener('load', observe, { once: true, signal });
        photos[0].addEventListener('error', observe, { once: true, signal });
      }
    }

    close.onclick = () => viewer.close();
    previous.onclick = () => showPhoto(index - 1);
    next.onclick = () => showPhoto(index + 1);
    viewer.onkeydown = event => {
      if (event.metaKey || event.altKey || event.ctrlKey) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      showPhoto(index + (event.key === 'ArrowRight' ? 1 : -1));
    };
    // Leave vertical gestures and pinch zoom to the browser.
    image.onpointerdown = event => {
      if (!event.isPrimary || event.button !== 0 || photos.length < 2) return;
      image.getAnimations().forEach(animation => animation.cancel());
      image.setPointerCapture(event.pointerId);
      start = event;
    };
    image.onpointermove = event => {
      if (start?.pointerId !== event.pointerId) return;
      image.style.translate = (event.clientX - start.clientX) + 'px';
    };
    image.onpointerup = event => {
      if (start?.pointerId !== event.pointerId) return;
      const dx = event.clientX - start.clientX;
      const dy = event.clientY - start.clientY;
      const swipe = Math.abs(dx) > Math.max(40, Math.abs(dy));
      if (swipe) showPhoto(index - Math.sign(dx));
      if (dx && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const offset = swipe ? -Math.sign(dx) * 32 : dx;
        image.animate([{ translate: offset + 'px' }, { translate: '0px' }], { duration: 160, easing: 'ease-out' });
      }
    };
    image.onlostpointercapture = () => {
      start = null;
      image.style.translate = '';
    };
    function removeViewer() {
      discardPreloads();
      image.removeAttribute('src');
      viewer.remove();
    }
    viewer.onclose = () => { if (!viewer.open) removeViewer(); };
    signal.addEventListener('abort', () => {
      if (upcoming) upcoming.disconnect();
      removeViewer();
    });
  }

  function connectReader(reader) {
    readerEvents = new AbortController();
    const { signal } = readerEvents;
    const main = reader.closest('main');
    const back = main.querySelector('.post-back');
    connectPhotos(reader, signal);
    // Keep keyboard scrolling available before the reader receives focus.
    window.addEventListener('keydown', event => {
      if (event.target !== document.body && event.target !== main && event.target !== back) return;
      if (event.altKey || event.ctrlKey || event.metaKey || reader.clientHeight >= reader.scrollHeight) return;
      const page = reader.clientHeight - 70;
      const delta = { ArrowDown: 48, ArrowUp: -48, PageDown: page, PageUp: -page,
        Home: -reader.scrollHeight, End: reader.scrollHeight, ' ': event.shiftKey ? -page : page };
      if (Object.hasOwn(delta, event.key)) {
        event.preventDefault();
        reader.scrollBy(0, delta[event.key]);
      }
    }, { signal });
    // Forward wheel input from the frame and the fixed All posts link.
    window.addEventListener('wheel', event => {
      if (event.ctrlKey || reader.contains(event.target) || event.target.closest('.photo-viewer') ||
          reader.clientHeight >= reader.scrollHeight) return;
      const unit = event.deltaMode === 1 ? 24 : event.deltaMode === 2 ? reader.clientHeight : 1;
      reader.scrollBy(0, event.deltaY * unit);
    }, { passive: true, signal });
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

  function pushPosition(url) {
    rememberPosition();
    activeId = newId();
    history.pushState({ id: activeId }, '', url);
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
        pushPosition(url);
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
    // Firefox and WebKit scroll to the fragment before popstate. Save the
    // reading position first so Back can undo a jump to the headline.
    if (link.matches('.signoff a[href="#article-cover"]')) {
      event.preventDefault();
      pushPosition(url);
      link.closest('.reader').scrollTop = 0;
      document.getElementById('article-cover').focus({ preventScroll: true });
      return;
    }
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
