# Mobile Scrolling Stack Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On Mobile (≤1023px), stack the five primary routes (Home/About/Work/Blog/Socials) into one scrolling document with the top nav scroll-syncing between sections. Posts stay paged; Desktop unchanged.

**Architecture:** All changes live in `index.html` — both the inline `<style>` block and the inline router script. A new `buildStack()` function composes the existing per-route renderers' output into one container with five `<section>` elements. The router gains a Mobile branch that mounts the stack once and re-uses it (rather than re-rendering on each hashchange). An `IntersectionObserver` writes the active section back to the URL and updates the nav's `.current` class.

**Tech Stack:** Vanilla HTML/CSS/JS. No build step. No test framework — verification is manual via the local preview server (Claude Preview MCP).

**Verification approach:** This project has no test framework. Each task ends with a manual verification step using `preview_start` / `preview_resize` / `preview_snapshot` to confirm the change works in a real browser at Mobile and Desktop viewports.

**Source spec:** `docs/superpowers/specs/2026-05-25-mobile-scrolling-stack-design.md`

---

## File structure

All work happens in one file:

- **Modify:** `index.html`
  - Inline `<style>` block (lines ~572–626): add Mobile-only styles for `.stack`, `.stack > section.home`, and `.stack .ben`. Add `html { scroll-behavior: smooth }` to the Mobile media query.
  - Inline router `<script>` (lines ~737–924): refactor `render()` to add a Mobile branch; add `buildStack()`, `isMobile()`, `scrollToSection()`, `attachScrollSpy()` helpers; add a `matchMedia` change listener.

No new files. No `content.js` changes. No asset changes.

---

## Task 1: Mobile stack scaffolding

Build the stack container and gate the router to mount it on Mobile primary routes. After this task, all five sections appear stacked on Mobile but with no scroll-to-section behavior yet (the page just shows the long document).

**Files:**
- Modify: `index.html` (style block + router script)

- [ ] **Step 1: Add `.stack` and section CSS scaffolding**

In `index.html`, inside the existing `@media (max-width: 1023px)` block (around line 572), add the following rules at the end of that block (just before its closing `}`):

```css
/* Stacked layout — all five primary routes live in one scrolling
   document on Mobile. Sections are normal blocks; their existing
   per-route padding provides between-section rhythm. */
.stack{ display: block; }
.stack > section{ display: block; }
```

- [ ] **Step 2: Add `buildStack()` and Mobile branch to the router**

In `index.html`, inside the inline router `<script>` (the IIFE starting around line 737), find the `renderers` object (around line 858) and add the following helper functions ABOVE it:

```javascript
function isMobile() {
  return window.matchMedia('(max-width: 1023px)').matches;
}

// Compose all five primary routes into one stack. Each section gets:
//   - id matching the route key (used by scroll-spy + scrollIntoView)
//   - className from the per-route renderer (preserves .home/.scroll/etc.)
//   - innerHTML from the per-route renderer
// We strip the outer <main> the renderer produces and re-wrap as <section>.
const STACK_KEYS = ['home', 'about', 'work', 'blog', 'socials'];

function buildStack() {
  const stack = document.createElement('main');
  stack.className = 'stack';
  STACK_KEYS.forEach(function (key) {
    const rendered = renderers[key]();
    const sec = document.createElement('section');
    sec.id = key;
    sec.className = rendered.className;
    sec.innerHTML = rendered.innerHTML;
    stack.appendChild(sec);
  });
  return stack;
}
```

Next, find the `render()` function (starts around line 867) and modify it. Replace the existing body of `render()` with:

```javascript
function render() {
  const { key, slug } = parseRoute();

  // Mobile branch: primary routes share one stacked document.
  if (isMobile() && key !== 'post') {
    const justMounted = !stackMounted;
    if (justMounted) {
      mount.replaceChildren(buildStack());
      stackMounted = true;
    }
    document.body.dataset.page = key;
    document.title = SITE.titles[key] || SITE.titles.home;
    updateRailCurrent(key);
    rewriteExternalLinks();
    // Focus the stack landmark on mount so screen readers announce
    // the new region. Scroll-spy updates (Task 4) do NOT refocus —
    // that would yank focus on every scroll.
    if (justMounted && !first) {
      const stackEl = mount.firstElementChild;
      if (stackEl) {
        stackEl.tabIndex = -1;
        stackEl.focus({ preventScroll: true });
      }
    }
    first = false;
    return;
  }

  // Desktop branch (and Post on any tier): paged routing as before.
  stackMounted = false;
  const renderer = renderers[key] || renderHome;
  const main = renderer(slug);

  mount.replaceChildren(main);
  document.body.dataset.page = key;

  if (key === 'post') {
    document.title = resolvePost(slug).post.browserTitle;
  } else {
    document.title = SITE.titles[key] || SITE.titles.home;
  }

  const active = key === 'post' ? 'blog' : key;
  updateRailCurrent(active);
  rewriteExternalLinks();

  window.scrollTo(0, 0);
  mount.querySelector('.scroll')?.scrollTo(0, 0);

  if (!first) {
    main.tabIndex = -1;
    main.focus({ preventScroll: true });
  }

  if (!first && !reduceMotion.matches) {
    mount.animate(
      [{ opacity: 0 }, { opacity: 1 }],
      { duration: DUR_MS, easing: EASE }
    );
  }
  first = false;
}
```

Above `render()`, near the existing `let first = true;` line (around line 744), add:

```javascript
let stackMounted = false;
```

Replace the rail-update and external-link blocks (the two `document.querySelectorAll('.rail a').forEach` and `mount.querySelectorAll('a[href]').forEach` blocks inside the old `render()`) with named helpers above `render()`:

```javascript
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
    if (!href || href.startsWith('#/') || href.startsWith('mailto:')) return;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  });
}
```

- [ ] **Step 3: Verify on Mobile viewport**

Start the preview, set the viewport to 390×844 (typical iPhone), navigate to `#/`, and confirm the page is one long document containing all five sections.

```
preview_start
preview_resize  width=390 height=844
preview_eval    location.hash = ''
preview_snapshot
```

Expected snapshot contents (in order, top to bottom):
- A `home` section containing the wordmark
- An `about` section with the about h1 and prose
- A `work` section with section labels and entries
- A `blog` section with the blog h1 and list
- A `socials` section with the socials h1 and list

If any section is missing or out of order, fix `buildStack()`.

- [ ] **Step 4: Verify Desktop unchanged**

Resize to Desktop and confirm paged behavior is intact.

```
preview_resize  width=1280 height=800
preview_eval    location.hash = '#/about'
preview_snapshot
```

Expected: only the About route is rendered (no stack). The wordmark/Work/Blog/Socials should NOT be present.

- [ ] **Step 5: Commit**

```bash
git add index.html
git commit -m "Mobile: scaffold stacked layout (5 sections in one document)"
```

---

## Task 2: Home section styling

Make the Home section fill the viewport with the wordmark anchored bottom-left. Before this task, the wordmark is still `position: fixed` and sits at the bottom of the viewport regardless of scroll, which doesn't make sense as a stack section.

**Files:**
- Modify: `index.html` (style block)

- [ ] **Step 1: Add Home-section styles inside the Mobile media query**

In the `@media (max-width: 1023px)` block, add the following rules near the `.stack` rules from Task 1:

```css
/* Home as a stack section. min-height 100svh so the wordmark reads
   as a hero filling roughly one viewport; flex bottom-left anchoring
   preserves the same composition as the Desktop fixed wordmark. */
.stack > section.home{
  min-height: 100svh;
  display: flex;
  align-items: flex-end;
  /* The .ben element has its own 0.25em padding (letterpress mask
     area). Subtract that from the canvas inset so the visible glyph
     edge sits at --canvas-pad-x — same math as the Desktop fixed
     positioning. */
  padding: calc(var(--canvas-pad-x) - 0.25em);
}
.stack > section.home .ben{
  position: static;
  left: auto;
  right: auto;
  bottom: auto;
}
```

- [ ] **Step 2: Verify the wordmark sits bottom-left of a viewport-tall section**

```
preview_resize  width=390 height=844
preview_eval    location.hash = ''; window.scrollTo(0, 0)
preview_screenshot
preview_inspect selector=#home  property=height
preview_inspect selector=#home > .ben  property=position
```

Expected:
- The screenshot shows the wordmark at the bottom-left of the viewport, with About not yet visible (Home fills the screen).
- `#home` height is approximately the viewport height (≥800px on 844px-tall preview).
- `.ben` position is `static`.

If the wordmark sits at the top of the section or in the middle, re-check the `display: flex; align-items: flex-end` rule.

- [ ] **Step 3: Verify scrolling reveals About**

```
preview_eval    window.scrollBy(0, 400)
preview_screenshot
```

Expected: scrolling down shows the About section below Home.

- [ ] **Step 4: Verify Desktop wordmark unchanged**

```
preview_resize  width=1280 height=800
preview_eval    location.hash = ''
preview_screenshot
preview_inspect selector=.ben  property=position
```

Expected: wordmark sits bottom-left of the viewport (as before). `.ben` position is `fixed` (the original rule still applies because `.stack > section.home` doesn't match on Desktop).

- [ ] **Step 5: Commit**

```bash
git add index.html
git commit -m "Mobile: style Home as a viewport-tall stack section"
```

---

## Task 3: Nav-tap scrolling

Make nav links scroll to their section instead of relying on the legacy paged behavior. After this task, tapping a nav link smooth-scrolls to that section on Mobile.

**Files:**
- Modify: `index.html` (style block + router script)

- [ ] **Step 1: Add `scroll-behavior: smooth` on Mobile**

In the `@media (max-width: 1023px)` block, add at the top (just inside the brace):

```css
/* Smooth scroll for nav-tap and any programmatic scrollIntoView.
   prefers-reduced-motion (handled by the global block at the bottom
   of this stylesheet) overrides this for users who want instant
   jumps. */
html{ scroll-behavior: smooth; }
```

- [ ] **Step 2: Add `scrollToSection()` helper and call it from the Mobile branch**

In the router script, above `render()`, add:

```javascript
// Instant on first paint and when re-mounting the stack from Post;
// smooth (via CSS scroll-behavior) for subsequent nav taps.
function scrollToSection(key, opts) {
  const target = document.getElementById(key);
  if (!target) return;
  const instant = opts && opts.instant;
  target.scrollIntoView({
    behavior: instant ? 'instant' : 'smooth',
    block: 'start'
  });
}
```

In the Mobile branch of `render()` (inside the `if (isMobile() && key !== 'post')` block), add a `scrollToSection` call. Replace the Mobile branch with:

```javascript
if (isMobile() && key !== 'post') {
  const justMounted = !stackMounted;
  if (justMounted) {
    mount.replaceChildren(buildStack());
    stackMounted = true;
  }
  document.body.dataset.page = key;
  document.title = SITE.titles[key] || SITE.titles.home;
  updateRailCurrent(key);
  rewriteExternalLinks();
  scrollToSection(key, { instant: first || justMounted });
  if (justMounted && !first) {
    const stackEl = mount.firstElementChild;
    if (stackEl) {
      stackEl.tabIndex = -1;
      stackEl.focus({ preventScroll: true });
    }
  }
  first = false;
  return;
}
```

- [ ] **Step 3: Verify nav-tap scrolls smoothly to the section**

```
preview_resize  width=390 height=844
preview_eval    location.hash = ''
preview_eval    document.querySelector('.rail a[data-route="work"]').click()
```

Wait ~400ms for the smooth scroll to complete, then:

```
preview_inspect selector=#work  property=getBoundingClientRect.top
preview_screenshot
```

Expected: `#work` top is at or near 0 (the section is scrolled to the top of the viewport). Screenshot shows the Work section.

- [ ] **Step 4: Verify Home link returns to top**

```
preview_eval    document.querySelector('.rail a[data-route="home"]').click()
```

Wait ~400ms:

```
preview_inspect selector=#home  property=getBoundingClientRect.top
preview_screenshot
```

Expected: `#home` top is at or near 0. Screenshot shows the wordmark.

- [ ] **Step 5: Verify initial deep-link scrolls instantly to the right section**

```
preview_eval    location.hash = '#/blog'; location.reload()
preview_resize  width=390 height=844
```

After reload:

```
preview_inspect selector=#blog  property=getBoundingClientRect.top
preview_screenshot
```

Expected: `#blog` top is at or near 0 on first paint (no animation). Screenshot shows the Blog section.

- [ ] **Step 6: Commit**

```bash
git add index.html
git commit -m "Mobile: smooth-scroll nav links to their stack section"
```

---

## Task 4: Scroll-spy (active section + URL sync)

Add an IntersectionObserver that tracks the currently-visible section. As the user scrolls, the nav's `.current` underline and the URL hash both follow.

**Files:**
- Modify: `index.html` (router script)

- [ ] **Step 1: Add `attachScrollSpy()` and integrate it**

In the router script, above `render()`, add:

```javascript
let scrollSpy = null;

// Section becomes "active" when its top crosses the middle of the
// viewport. rootMargin of `-50% 0px -49% 0px` creates a ~1%-tall
// slab at the vertical midpoint; exactly one section intersects it
// at any scroll position, which makes the transition unambiguous.
function attachScrollSpy() {
  if (scrollSpy) scrollSpy.disconnect();
  scrollSpy = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      const key = entry.target.id;
      updateRailCurrent(key);
      // home → '#/' (matches the existing route parser's idea of root).
      const hash = key === 'home' ? '#/' : '#/' + key;
      if (location.hash !== hash) {
        history.replaceState(null, '', hash);
        document.body.dataset.page = key;
        document.title = SITE.titles[key] || SITE.titles.home;
      }
    });
  }, { rootMargin: '-50% 0px -49% 0px', threshold: 0 });
  STACK_KEYS.forEach(function (key) {
    const el = document.getElementById(key);
    if (el) scrollSpy.observe(el);
  });
}
```

In the Mobile branch of `render()`, call `attachScrollSpy()` right after building the stack. Replace the `if (justMounted)` block with:

```javascript
if (justMounted) {
  mount.replaceChildren(buildStack());
  stackMounted = true;
  attachScrollSpy();
}
```

- [ ] **Step 2: Verify the active link updates as you scroll**

```
preview_resize  width=390 height=844
preview_eval    location.hash = ''; window.scrollTo(0, 0)
preview_eval    document.querySelector('.rail a.current')?.dataset.route
```

Expected output: `"home"`.

Scroll down past Home into About:

```
preview_eval    document.getElementById('about').scrollIntoView({ block: 'start' })
```

Wait ~400ms:

```
preview_eval    document.querySelector('.rail a.current')?.dataset.route
```

Expected output: `"about"`.

Continue through each section (work, blog, socials) and verify the current link updates.

- [ ] **Step 3: Verify the URL hash updates as you scroll**

While still scrolled to About:

```
preview_eval    location.hash
```

Expected output: `"#/about"`.

Scroll to home:

```
preview_eval    document.getElementById('home').scrollIntoView({ block: 'start' })
```

Wait, then:

```
preview_eval    location.hash
```

Expected output: `"#/"` (just the slash for Home).

- [ ] **Step 4: Verify no infinite loop or duplicate history entries**

```
preview_eval    const startLen = history.length; document.getElementById('socials').scrollIntoView({ block: 'start' }); setTimeout(() => console.log('delta:', history.length - startLen), 500)
preview_console_logs
```

Expected: `delta: 0` — `replaceState` does not push history entries.

- [ ] **Step 5: Verify scroll-spy does not steal focus**

```
preview_eval    document.querySelector('.rail a[data-route="home"]').focus(); document.activeElement.dataset.route
```

Expected output: `"home"` (the rail link).

Scroll-trigger a section change:

```
preview_eval    document.getElementById('work').scrollIntoView({ block: 'start' })
```

Wait ~400ms, then:

```
preview_eval    document.activeElement.dataset.route || document.activeElement.tagName
```

Expected: still `"home"` (the rail link — focus did not move to the section).

- [ ] **Step 6: Commit**

```bash
git add index.html
git commit -m "Mobile: scroll-spy syncs active nav link + URL to visible section"
```

---

## Task 5: Post navigation (tear-down + section-anchored return)

Going to a Post must tear down the stack. Returning to a primary route must rebuild the stack and scroll to the section the user was on. After this task, blog → post → back returns to the Blog section.

**Files:**
- Modify: `index.html` (router script)

- [ ] **Step 1: Verify current behavior breaks (sanity check)**

Before making changes, confirm that today's code does not section-restore on back. With Task 4 in place:

```
preview_resize  width=390 height=844
preview_eval    location.hash = '#/blog'
```

Wait ~400ms, then click a blog item:

```
preview_eval    document.querySelector('#blog li a.title').click()
```

Then back:

```
preview_eval    history.back()
```

Wait ~400ms:

```
preview_inspect selector=#blog  property=getBoundingClientRect.top
```

Without the fix: `#blog` top is likely far above 0 (or 0 if browser default scroll-restoration happens to work). Either way, the next steps make this deterministic.

- [ ] **Step 2: Disconnect the scroll-spy when tearing down**

The scroll-spy already updates the URL hash via `replaceState` as the user scrolls (Task 4). That means when the user taps a blog item, the URL is already `#/blog` (or whatever section they were on). Clicking the post link pushes a new history entry `#/post/<slug>`. Back-navigation restores `#/blog`, which the router uses to scroll to the right section. **No separate "last section" tracking is needed — the URL is the source of truth.**

What we DO need: disconnect the observer when leaving the stack, so it doesn't try to observe detached sections after the next `replaceChildren`.

In `render()`, find the line `stackMounted = false;` at the start of the non-Mobile branch and replace it with:

```javascript
// Tearing down the stack (entering Post on Mobile, or switching to
// Desktop). Disconnect the scroll-spy so it doesn't try to observe
// detached sections.
if (stackMounted) {
  if (scrollSpy) { scrollSpy.disconnect(); scrollSpy = null; }
  stackMounted = false;
}
```

- [ ] **Step 3: Verify blog → post → back lands on Blog**

```
preview_resize  width=390 height=844
preview_eval    location.hash = '#/blog'
```

Wait ~400ms, click a blog item:

```
preview_eval    document.querySelector('#blog li a.title').click()
preview_eval    location.hash
```

Expected: hash is `#/post/<slug>`.

Then go back:

```
preview_eval    history.back()
```

Wait ~400ms:

```
preview_eval    location.hash
preview_inspect selector=#blog  property=getBoundingClientRect.top
preview_screenshot
```

Expected: hash is `#/blog`. `#blog` top is at or near 0. Screenshot shows the Blog section.

- [ ] **Step 4: Verify scroll-spy reattaches after Post → primary**

After Step 3, scroll within the rebuilt stack:

```
preview_eval    document.getElementById('socials').scrollIntoView({ block: 'start' })
```

Wait ~400ms:

```
preview_eval    document.querySelector('.rail a.current')?.dataset.route
preview_eval    location.hash
```

Expected: current link is `socials`; hash is `#/socials`. (Confirms a new IntersectionObserver is attached to the rebuilt stack.)

- [ ] **Step 5: Commit**

```bash
git add index.html
git commit -m "Mobile: disconnect scroll-spy when leaving stack; URL drives section restore on return"
```

---

## Task 6: Resize handling across breakpoint

If the user resizes the browser across 1023px while the page is open, re-run the router so the layout switches tiers cleanly.

**Files:**
- Modify: `index.html` (router script)

- [ ] **Step 1: Listen for breakpoint changes**

In the router script, find the existing `window.addEventListener('hashchange', render);` line near the bottom of the IIFE. Just above it, add:

```javascript
// Re-render when crossing the Mobile/Desktop boundary so the layout
// matches the new tier.
window.matchMedia('(max-width: 1023px)').addEventListener('change', function () {
  // Force the next render to behave as initial — tear down whatever
  // is mounted and rebuild from scratch.
  if (scrollSpy) { scrollSpy.disconnect(); scrollSpy = null; }
  stackMounted = false;
  first = true;
  render();
});
```

- [ ] **Step 2: Verify resize Mobile → Desktop**

```
preview_resize  width=390 height=844
preview_eval    location.hash = '#/about'
```

Wait ~400ms, then resize:

```
preview_resize  width=1280 height=800
preview_snapshot
```

Expected: only the About route is rendered (paged). No stack. Other sections (Home wordmark, Work, Blog, Socials) are NOT present.

- [ ] **Step 3: Verify resize Desktop → Mobile**

```
preview_resize  width=1280 height=800
preview_eval    location.hash = '#/work'
```

Wait ~400ms:

```
preview_resize  width=390 height=844
preview_snapshot
```

Expected: the stack is present (all five sections), scrolled to `#work` on first paint.

- [ ] **Step 4: Commit**

```bash
git add index.html
git commit -m "Mobile: re-render across the 1023px tier boundary on resize"
```

---

## Task 7: Final verification pass

End-to-end manual QA against every Success Criterion in the spec.

**Files:** None — verification only.

- [ ] **Step 1: Restart the preview with a clean state**

```
preview_stop
preview_start
preview_resize  width=390 height=844
preview_eval    location.hash = ''; location.reload()
```

- [ ] **Step 2: Success criterion — wordmark fills viewport, swipe reveals next sections**

```
preview_screenshot
```

Expected: wordmark bottom-left, fills one viewport.

```
preview_eval    window.scrollBy(0, 600)
preview_screenshot
```

Expected: About section visible.

- [ ] **Step 3: Success criterion — nav-tap smooth-scrolls; "Home" returns to top**

```
preview_eval    location.hash = ''; window.scrollTo(0, 0)
preview_eval    document.querySelector('.rail a[data-route="socials"]').click()
```

Wait ~500ms:

```
preview_inspect selector=#socials  property=getBoundingClientRect.top
```

Expected: at or near 0.

```
preview_eval    document.querySelector('.rail a[data-route="home"]').click()
```

Wait ~500ms:

```
preview_inspect selector=#home  property=getBoundingClientRect.top
```

Expected: at or near 0.

- [ ] **Step 4: Success criterion — active link + URL track scroll**

```
preview_eval    document.getElementById('work').scrollIntoView({ block: 'start' })
```

Wait ~500ms:

```
preview_eval    [document.querySelector('.rail a.current')?.dataset.route, location.hash]
```

Expected: `["work", "#/work"]`.

- [ ] **Step 5: Success criterion — cross-tier URL compatibility**

```
preview_eval    location.hash = '#/work'; location.reload()
preview_resize  width=390 height=844
```

After reload:

```
preview_inspect selector=#work  property=getBoundingClientRect.top
```

Expected: at or near 0 (Mobile loaded with Work in view).

```
preview_resize  width=1280 height=800
preview_eval    location.reload()
```

After reload:

```
preview_snapshot
```

Expected: Desktop paged view shows only the Work route.

- [ ] **Step 6: Success criterion — blog → post → back returns to Blog**

```
preview_resize  width=390 height=844
preview_eval    location.hash = '#/blog'; location.reload()
```

Wait ~500ms:

```
preview_eval    document.querySelector('#blog li a.title').click()
```

Wait ~500ms:

```
preview_snapshot
```

Expected: snapshot shows the Post view (title, dek, body, signoff).

```
preview_eval    history.back()
```

Wait ~500ms:

```
preview_inspect selector=#blog  property=getBoundingClientRect.top
preview_screenshot
```

Expected: `#blog` at top; screenshot shows the Blog section.

- [ ] **Step 7: Success criterion — Desktop unchanged**

```
preview_resize  width=1280 height=800
preview_eval    location.hash = ''; location.reload()
preview_screenshot
```

Expected: wordmark fixed at bottom-left, rail nav on the right (rotated), no stack.

Walk through `#/about`, `#/work`, `#/blog`, `#/socials` and confirm each renders the single route, not the stack.

- [ ] **Step 8: Check console for errors across the full QA pass**

```
preview_console_logs
```

Expected: no JS errors. (Warnings from third-party fonts or similar are acceptable; errors from our code are not.)

- [ ] **Step 9: Final visual check on a tall Mobile viewport (no chrome bar artifacts)**

```
preview_resize  width=390 height=844
preview_eval    location.hash = ''; window.scrollTo(0, 0)
preview_screenshot
```

Expected: wordmark visible, not cut off at the bottom edge (this confirms `100svh` is doing its job).

- [ ] **Step 10: No code commit (verification only)**

This task does not produce a commit. If issues are found during this pass, fix them in a follow-up commit and re-run from Step 1.
