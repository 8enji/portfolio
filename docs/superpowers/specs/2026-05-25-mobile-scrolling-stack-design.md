# Mobile Scrolling Stack — Design Pass

**Date:** 2026-05-25
**Scope:** `index.html` (router + styles). No `content.js` or asset changes.

## Problem

On Mobile (≤1023px) the site uses the same paged SPA model as Desktop: tapping a nav link swaps `#page` to a different route, leaving exactly one section visible at a time. On a touch device this reads as unpolished — five pages that each fit comfortably on one screen, presented one at a time with a route flip between them, when the natural touch gesture is scroll.

The five primary routes (Home, About, Work, Blog, Socials) are short enough that they can coexist in a single document. Post articles are not — they're long-form and stay paged.

## Goal

On Mobile, when the route is one of the five primary routes, render **all five sections stacked** as one scrollable document. The top nav links scroll to the corresponding section instead of swapping the page. The active nav link and the URL hash both follow the user's scroll position.

Desktop (1024–1599) and Large (≥1600) tiers are unchanged. Posts remain paged on every tier.

## The system

### Layout

When the route is `home / about / work / blog / socials` on Mobile, the router mounts **one container** holding all five sections in order:

```
<main class="stack">
  <section id="home"    class="home">    …wordmark…           </section>
  <section id="about"   class="about">   …h1 + body…          </section>
  <section id="work"    class="scroll">  …entries…            </section>
  <section id="blog"    class="blog">    …h1 + ul…            </section>
  <section id="socials" class="socials"> …h1 + ul…            </section>
</main>
```

Each section keeps its existing per-route renderer (the markup currently produced by `renderHome / renderAbout / …`). The router's mobile branch composes them; it does not re-template the contents.

On the Post route (`#/post/<slug>`), Mobile renders the existing single-page Post view — no stack.

### Home as a section

`.ben` currently uses `position: fixed` (bottom-left, capped at the gutter on the right). On Mobile in stacked mode it becomes an in-flow element:

- `<section id="home">` has `min-height: 100svh` so the wordmark reads as a hero filling roughly one viewport.
- `.ben` inside that section drops `position: fixed`; it sits bottom-left of the section via flex/grid positioning. Horizontal inset matches `--canvas-pad-x`; bottom inset matches `--canvas-pad-x` (same equalization as the current fixed rule).
- `100svh` (small viewport height) keeps the wordmark in view even when the mobile browser's URL bar is expanded.

### Scrolling and nav sync

- `html { scroll-behavior: smooth }` on Mobile so any programmatic scroll animates. The global `prefers-reduced-motion` rule already neutralizes this for users who want instant jumps.
- Nav `href`s stay unchanged (`#/about` etc.) — see *Route → anchor mapping* below. Tapping a nav link fires `hashchange`; the router calls `scrollIntoView` on the matching section, which inherits the smooth behavior.
- One `IntersectionObserver` watches the five sections with `rootMargin` set so the "current" section is whichever one occupies the viewport center. When that changes:
  - The corresponding `.rail a` gets `current` (existing underline recipe — no new CSS).
  - The URL hash is updated via `history.replaceState`: `#/` for home, `#/about`, `#/work`, `#/blog`, `#/socials` for the rest. `replaceState` (not `pushState`) so the user's back button still steps between real navigations (e.g., Post → stack), not between scroll positions.
- Deep-link load: if the page loads with `#/work` on Mobile, the router renders the stack, then scrolls to `#work` (instant — no smooth-scroll on load).

### Route → anchor mapping

Nav `href`s stay `#/about`, `#/work`, etc. on every tier — unchanged. The slash-prefixed form is invalid as a fragment ID, so the browser doesn't try to scroll on click; it just fires `hashchange`. The router's hashchange handler does the rest.

Section IDs in the stack DOM are bare: `id="home"`, `id="about"`, `id="work"`, `id="blog"`, `id="socials"`. The router maps route key → section ID (the key already matches).

URLs the user sees and shares are always `#/about` (with slash). Cross-tier compatible: a Desktop friend opening the URL gets the normal route; a Mobile user gets the stack scrolled to that section.

### CSS changes

All changes guarded by `@media (max-width: 1023px)`:

- `.stack` — new container, no special styling beyond being a normal block.
- `.stack > section.home` — `min-height: 100svh`; positions `.ben` bottom-left via `display: flex; align-items: flex-end`.
- `.ben` inside `.stack` — drop `position: fixed`, drop the `left/right/bottom` insets; horizontal padding via the section's `--canvas-pad-x`.
- `html` — `scroll-behavior: smooth` (Mobile only).
- Existing per-section padding (`.about`, `.blog`, `.socials`, `.scroll`, etc.) already provides between-section breathing room. No separators added.

The top nav bar (the `@media (max-width: 1023px), (max-height: 600px)` block on `.rail`) is unchanged.

### Router changes

The router (`render()` in the inline script) gains a Mobile branch:

```
function isMobile() { return window.matchMedia('(max-width: 1023px)').matches; }

if (isMobile() && key !== 'post') {
  if (!stackMounted) {
    mount.replaceChildren(renderStack());      // <main class="stack"> with all 5 sections
    attachScrollSpy();                         // IntersectionObserver → updates .current + replaceState
    stackMounted = true;
  }
  scrollToSection(key, { instant: firstRender || cameFromPost });
} else if (key === 'post') {
  stackMounted = false;
  mount.replaceChildren(renderPost(slug));
}
```

Smooth scroll comes from `html { scroll-behavior: smooth }` on Mobile — both nav-tap navigation (via hashchange → `scrollIntoView`) and any other programmatic scroll inherit it. Initial load and Post-→-stack return use `scrollIntoView({ behavior: 'instant' })` to bypass the smooth default.

IntersectionObserver behavior: when the active section changes, update `.rail a.current` (existing styling) and call `history.replaceState(null, '', '#/' + key)`. `replaceState` does not fire `hashchange`, so this can't loop with the router.

Post → back: when navigating to Post, save the current section key. When returning to the stack, render it and `scrollIntoView` (instant) for the saved section. This isn't pixel-perfect scroll restore, but matches what the user expects (they were on Blog, they return on Blog).

Resize handling: if the viewport crosses the 1023px boundary while the page is open, re-run the router so the layout matches the new tier. (`matchMedia.addEventListener('change', render)`.)

### Edge cases

- **Stack → Post → back:** Mobile renders Post view. Back button (or any return to a primary route) rebuilds the stack and scrolls to the section the user was on when they left (tracked via the scroll-spy's last value). Not pixel-perfect, but section-anchored, which is what the user expects.
- **Post → tap a nav link:** Mobile tapping "About" from Post sets the hash to `#/about`. The router builds the stack, then scrolls to `#about`.
- **Focus management:** The existing post-render focus move (to `main` for screen readers) fires when the stack is first mounted or when Post is opened. Within-stack scroll-spy updates do not move focus — that would yank focus on every scroll.
- **Click flash:** The existing delegated click-flash listener works as-is (no changes needed).

## Out of scope

- Desktop/Large changes — those keep paged routing.
- Post inline expansion — Posts stay paged on every tier.
- Animated section transitions during scroll — section padding is the only separator; no extra motion.
- Section-by-section background changes — the gradient is the same single layer everywhere.

## Success criteria

- On a Mobile viewport, opening the site shows the wordmark filling one viewport; flicking up reveals About, Work, Blog, Socials in order with smooth native scroll.
- Tapping any of the five nav links smooth-scrolls to that section. Tapping "Home" returns to the top.
- As the user scrolls, the active nav underline and the URL hash track the visible section.
- Sharing the URL `#/work` and opening it on Desktop loads the Work route; opening it on Mobile loads the stack scrolled to the Work section.
- Tapping a blog item opens the Post view; tapping back returns to the stack with the Blog section still in view.
- On Desktop (≥1024px), behavior is identical to today.
