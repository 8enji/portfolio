# Responsive Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace fluid `clamp()`-based responsiveness with a content-first, three-tier stepped system (Mobile ≤1023, Desktop 1024–1599, Large ≥1600), and replace the bottom-horizontal Mobile rail with a hamburger overlay. Text no longer continuously resizes as the browser is dragged — it snaps once at each breakpoint.

**Architecture:** All edits live in `index.html` (the `<style>` block plus a small `<button>` and inline SVG in `<body>` and ~50 lines of inline JS). Strategy is incremental — Desktop + Large changes first (Mobile keeps old behavior), then Mobile is moved to the new system in three focused steps. Each task is one commit; **the page renders correctly at every commit boundary**.

**Tech Stack:** Vanilla CSS custom properties + `@media` queries; inline SVG icon; vanilla JS for hamburger interactivity. Preview server: `python3 -m http.server 8766` via `.claude/launch.json` (already configured).

## Design summary

*(The spec doc was skipped per user request; the design lives in the conversation that produced this plan.)*

- **Three viewport tiers.** Mobile ≤1023px (hamburger nav, document scroll, top-anchored), Desktop 1024–1599px (rotated rail + 70/30 canvas), Large ≥1600px (same composition, larger type).
- **Stepped type.** Every type role has 3 fixed values (one per tier). No `clamp()`. Text snaps at breakpoints, never resizes continuously.

  | Role | Mobile | Desktop | Large |
  |---|---|---|---|
  | `--fs-micro` | 11 | 12 | 13 |
  | `--fs-meta` | 12 | 13 | 14 |
  | `--fs-link` | 12 | 13 | 14 |
  | `--fs-prose` | 18 | 24 | 28 |
  | `--fs-dek` | 19 | 25 | 29 |
  | `--fs-h1-page` | 64 | 120 | 160 |
  | `--fs-h1-post` | 52 | 96 | 128 |
  | `--fs-hero` | 72 | 160 | 240 |

- **Canvas tokens.** Mobile fixed 24px (pad-x = gutter = 24px). Desktop + Large fluid: `--canvas-pad-x: 5vw`, `--canvas-gutter: 22vw` (tightened from current 30vw to unlock 63ch post-body at the 1024 floor).
- **Measures unchanged.** `--measure-narrow: 42ch`, `--measure-wide: 63ch`. Character-bound, so they scale with the stepped type.
- **Mobile route layouts.** Document scroll (no fixed-inset `.scroll`), top-anchored (no `min-height: 100vh; flex; align-items: center`), no fade masks.
- **Mobile nav.** Hamburger button top-right (SVG three-line icon, morphs to X). Full-viewport overlay reuses the `.rail` element; paper gradient stays visible (no scrim); links vertically centered as Archivo Black caps at 32px. Fade animation via existing `--dur`/`--ease`. Focus trap, scroll lock, Escape to close.
- **No vertical breakpoints.** Mobile design already handles short phone screens; very short Desktop viewports are rare and accepted.

---

## Pre-flight

- [ ] **Start the preview server**

```
mcp__Claude_Preview__preview_start({ name: "portfolio" })
```

Note the returned `serverId` — every preview tool call below needs it. (If the server is already running, the call returns `reused: true`; same `serverId`.)

- [ ] **Confirm a clean working tree**

```bash
git status
```

Expected: `On branch main`, working tree clean (or only untracked files).

- [ ] **Capture baseline screenshots at key widths and every route**

For each viewport (360, 768, 1024, 1200, 1600, 1920) × each route (home, work, about, blog, socials, post/dns-resolver-weekend), screenshot the current page. Stash for comparison after each task (use whatever scratch directory you like).

```
mcp__Claude_Preview__preview_resize({ serverId, width: 360, height: 800 })
mcp__Claude_Preview__preview_eval({ serverId, expression: "window.location.hash = '#/'; new Promise(r => setTimeout(r, 400));" })
mcp__Claude_Preview__preview_screenshot({ serverId })
```

(Repeat for each width × route combination.)

---

## Task 1: Step type for Desktop + Large; tighten Desktop gutter

**Goal:** Replace the fluid `clamp()` type scale with stepped Desktop-tier defaults; add a Large tier media query for the +1600px uplift; tighten the Desktop gutter from 30vw to 22vw so post-body fits its 63ch measure at the 1024 floor. Mobile is intentionally unchanged in this task — the existing `@media (max-width: 900px)` block continues to handle small screens with old behavior.

**Files:**
- Modify: `index.html` — `:root` block (type scale lines ~46–53 and canvas tokens lines ~71–73); add a new Large `@media` block after the `:root` block.

- [ ] **Step 1: Replace `:root` type scale with Desktop stepped values**

Find (in the `:root` block, around lines 46-53):

```css
    /* Type scale. One clamp() per role; collapsed near-duplicates. */
    --fs-micro:    clamp(10px, 0.85vw, 12px);  /* tweak headers, signoff */
    --fs-meta:     clamp(11px, 0.9vw, 13px);   /* section labels, entry meta, post h2 */
    --fs-link:     clamp(11px, 0.92vw, 13px);  /* rail nav, entry link button */
    --fs-prose:    clamp(20px, 1.65vw, 28px);  /* entry/about/blog/socials/post prose */
    --fs-dek:      clamp(20px, 1.7vw, 26px);   /* post dek */
    --fs-h1-page:  clamp(56px, 9.5vw, 160px);  /* about/blog/socials h1 + entry h2 */
    --fs-h1-post:  clamp(48px, 7.6vw, 124px);  /* h1.title */
    --fs-hero:     16vw;                       /* wordmark */
```

Replace with:

```css
    /* === TYPE SCALE (stepped, one value per role per tier) ===
       Defaults are the Desktop tier (1024–1599px viewport). Mobile
       (≤1023px) and Large (≥1600px) values are set in their media
       queries below. Text never continuously resizes — it snaps
       once at each breakpoint. */
    --fs-micro:    12px;    /* tweak headers, signoff */
    --fs-meta:     13px;    /* section labels, entry meta, post h2 */
    --fs-link:     13px;    /* rail nav, entry link button */
    --fs-prose:    24px;    /* entry/about/blog/socials/post prose */
    --fs-dek:      25px;    /* post dek */
    --fs-h1-page:  120px;   /* about/blog/socials h1 + entry h2 */
    --fs-h1-post:  96px;    /* h1.title */
    --fs-hero:     160px;   /* wordmark */
```

- [ ] **Step 2: Tighten the Desktop gutter**

Find (in the `:root` block, around lines 71–73):

```css
    /* === CANVAS COMPOSITION (viewport-bound) ===
       The 70/30 page split — composition rule about dividing canvas,
       not a rhythm rule about text. Stays in vw on purpose. */
    --canvas-pad-x:  5vw;   /* left content edge */
    --canvas-gutter: 30vw;  /* right gutter (rail lives here) */
```

Replace with:

```css
    /* === CANVAS COMPOSITION (viewport-bound) ===
       Fluid in vw so the canvas breathes with the viewport. Empty
       space, not text — these resize continuously without resizing
       any text. Gutter tightened from 30vw → 22vw so post-body
       hits its full 63ch measure even at the 1024px Desktop floor. */
    --canvas-pad-x:  5vw;   /* left content edge */
    --canvas-gutter: 22vw;  /* right gutter (rail lives here) */
```

- [ ] **Step 3: Add the Large tier media query**

Find the existing `/* ================================================ RESPONSIVE */` comment and the `@media (max-width: 900px){ ... }` block immediately after it (around line 544). Insert a NEW `@media` block just BEFORE the existing one (so the existing Mobile block stays intact for now). The structure becomes:

```css
  /* ================================================ RESPONSIVE TIERS
     Two breakpoints, three viewport tiers — derived from content's
     stress points, not device classes:
       Mobile ≤1023px  — rotated rail can no longer share space with
                         body at target measure; layout switches to
                         document-scroll + hamburger overlay.
       Large  ≥1600px  — desktop type starts feeling underweight
                         against canvas; type steps up.
     Type stepped once per tier. Canvas tokens stepped at Mobile.
     The legacy ≤900px block below is replaced in Tasks 2–4. */

  /* --- LARGE (≥1600px) --- type tier overrides --- */
  @media (min-width: 1600px){
    :root{
      --fs-micro:    13px;
      --fs-meta:     14px;
      --fs-link:     14px;
      --fs-prose:    28px;
      --fs-dek:      29px;
      --fs-h1-page:  160px;
      --fs-h1-post:  128px;
      --fs-hero:     240px;
    }
  }

  /* ================================================ RESPONSIVE
     [unchanged in this task — replaced by the new ≤1023px Mobile
      tier in Tasks 2–4] */
  @media (max-width: 900px){
    /* ... existing rules unchanged ... */
  }
```

- [ ] **Step 4: Verify type snaps and Desktop body hits 63ch at the 1024 floor**

Confirm Desktop type:

```
mcp__Claude_Preview__preview_resize({ serverId, width: 1280, height: 800 })
mcp__Claude_Preview__preview_eval({ serverId, expression: "window.location.hash = '#/post/dns-resolver-weekend'; new Promise(r => setTimeout(r, 400));" })
mcp__Claude_Preview__preview_inspect({ serverId, selector: ".post .body", property: "font-size" })
```

Expected: `24px`.

Confirm Large type kicks in at 1600:

```
mcp__Claude_Preview__preview_resize({ serverId, width: 1600, height: 900 })
mcp__Claude_Preview__preview_inspect({ serverId, selector: ".post .body", property: "font-size" })
```

Expected: `28px`.

Confirm Desktop body width at the 1024 floor:

```
mcp__Claude_Preview__preview_resize({ serverId, width: 1024, height: 800 })
mcp__Claude_Preview__preview_inspect({ serverId, selector: ".post .body", property: "width" })
```

Expected: between 720–760px (≈ 60–63ch at 24px Desktop body — the gutter tightening should put us right at the 63ch target).

Confirm wordmark snapped from `16vw` to a fixed pixel value at Desktop:

```
mcp__Claude_Preview__preview_resize({ serverId, width: 1280, height: 800 })
mcp__Claude_Preview__preview_eval({ serverId, expression: "window.location.hash = '#/'; new Promise(r => setTimeout(r, 400));" })
mcp__Claude_Preview__preview_inspect({ serverId, selector: ".ben", property: "font-size" })
```

Expected: `160px`.

Confirm Mobile is unchanged (still using clamps under the old 900px media query):

```
mcp__Claude_Preview__preview_resize({ serverId, width: 600, height: 800 })
mcp__Claude_Preview__preview_screenshot({ serverId })
```

Expected: visually similar to Mobile baseline screenshot (bottom-horizontal rail, centered routes, fade masks intact).

- [ ] **Step 5: Commit**

```bash
git add index.html
git commit -m "$(cat <<'EOF'
Responsive: step Desktop + Large type; tighten gutter to 22vw

Replaces every clamp() value in :root with a single Desktop-tier
fixed size. Adds @media (min-width: 1600px) Large tier for an
uplifted type set on big monitors. Tightens --canvas-gutter from
30vw → 22vw so post-body hits its 63ch measure target at the
1024px Desktop floor.

Mobile (≤900px) intentionally unchanged in this commit — the
legacy media query continues to govern small screens until Tasks
2–4 migrate it to the new 1023px Mobile tier with stepped values
and the hamburger overlay.

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
EOF
)"
```

---

## Task 2: Move Mobile breakpoint to 1023; step Mobile type + canvas

**Goal:** Migrate the existing `@media (max-width: 900px)` block to the new `@media (max-width: 1023px)` breakpoint. Replace its `clamp()` type values with stepped Mobile values. Add stepped Mobile canvas tokens (24px fixed). Layout/rail rules are kept intact in this task — Mobile still has bottom-horizontal rail and centered routes, just at the new breakpoint with new type sizes.

**Files:**
- Modify: `index.html` — the existing `@media (max-width: 900px){ ... }` block.

- [ ] **Step 1: Replace the `@media (max-width: 900px)` block with the new `@media (max-width: 1023px)` Mobile tier**

Find the existing block (around lines 544–573):

```css
  /* ================================================ RESPONSIVE
     [unchanged in this task — replaced by the new ≤1023px Mobile
      tier in Tasks 2–4] */
  @media (max-width: 900px){
    /* Rail moves to the bottom on mobile, so the right gutter
       collapses — content uses the full width. */
    :root{ --canvas-gutter: 5vw; }
    .ben{ right: auto; }
    .rail{
      top: auto; bottom: 1.4vw; right: auto; left: 50%;
      transform: translateX(-50%) rotate(0deg);
      transform-origin: center;
      gap: 1.6em;
    }
    .entry{ padding-bottom: 8vw; }
    .entry .body{ grid-column: 1 / span 12; }
    .entry .body p,
    .entry .meta{ font-size: clamp(19px, 5vw, 24px); }
    .entry .body p{ max-width: 36ch; }
    .entry h2,
    .about h1, .blog h1, .socials h1{ font-size: clamp(48px, 14vw, 96px); }
    .entry h2{ margin-bottom: 0.5em; }
    .entry .meta{ grid-template-columns: 1fr; gap: 0.4em; }

    .about, .blog, .socials{ padding: var(--space-lg) var(--canvas-pad-x); }
    .about p{ font-size: clamp(19px, 5vw, 24px); max-width: 36ch; }
    .blog ul, .socials ul{ font-size: clamp(19px, 5vw, 24px); }

    .post{ padding: 0 var(--canvas-pad-x); }
    h1.title{ font-size: clamp(40px, 11vw, 80px); }
    .post .body{ font-size: clamp(19px, 5vw, 24px); max-width: 100%; }
  }
```

Replace with (new breakpoint at 1023; stepped Mobile type + canvas tokens via `:root` overrides; per-element type `font-size: clamp(...)` lines removed because tokens already cascade through):

```css
  /* --- MOBILE (≤1023px) --- type, canvas, and (legacy) layout overrides --- */
  @media (max-width: 1023px){
    :root{
      /* Type tier — stepped, one fixed value per role. */
      --fs-micro:    11px;
      --fs-meta:     12px;
      --fs-link:     12px;
      --fs-prose:    18px;
      --fs-dek:      19px;
      --fs-h1-page:  64px;
      --fs-h1-post:  52px;
      --fs-hero:     72px;

      /* Canvas tier — no rail, so gutter collapses to match pad-x.
         Fixed pixels (not vw) so margins stay consistent across the
         360–1023px Mobile range — content edges don't drift. */
      --canvas-pad-x:  24px;
      --canvas-gutter: 24px;
    }

    /* Wordmark fills width — no rail gutter to respect. */
    .ben{ right: auto; }

    /* Bottom-horizontal Mobile rail (legacy — replaced by hamburger in Task 4). */
    .rail{
      top: auto; bottom: 1.4vw; right: auto; left: 50%;
      transform: translateX(-50%) rotate(0deg);
      transform-origin: center;
      gap: 1.6em;
    }

    /* Entry breathing room and meta-stack (carried over from old block). */
    .entry{ padding-bottom: var(--space-md); }
    .entry h2{ margin-bottom: var(--space-xs); }
    .entry .meta{ flex-direction: column; gap: var(--space-xs); }

    /* Centered routes keep their padding spec; layout-flip to top-anchored
       happens in Task 3. Symmetric horizontal padding (no rail gutter). */
    .about, .blog, .socials{ padding: var(--space-lg) var(--canvas-pad-x); }

    /* Post horizontal padding becomes symmetric. */
    .post{ padding: 0 var(--canvas-pad-x); }
  }
```

(The per-element `font-size: clamp(...)` overrides are gone — they're no longer needed because each element already reads its token (`var(--fs-prose)`, `var(--fs-h1-page)`, etc.) and the token itself is now stepped via `:root` overrides. Same with `max-width: 36ch` and `max-width: 100%` on body — measures now self-scale from the stepped type, and the column constraints from `--canvas-pad-x: 24px` mean prose naturally fills the available width on phone-sized viewports.)

- [ ] **Step 2: Verify Mobile breakpoint and type/canvas step**

```
mcp__Claude_Preview__preview_resize({ serverId, width: 360, height: 800 })
mcp__Claude_Preview__preview_eval({ serverId, expression: "window.location.hash = '#/post/dns-resolver-weekend'; new Promise(r => setTimeout(r, 400));" })
mcp__Claude_Preview__preview_inspect({ serverId, selector: ".post .body", property: "font-size" })
```

Expected: `18px` (Mobile tier).

```
mcp__Claude_Preview__preview_resize({ serverId, width: 1023, height: 800 })
mcp__Claude_Preview__preview_inspect({ serverId, selector: ".post .body", property: "font-size" })
```

Expected: `18px` (still Mobile at 1023).

```
mcp__Claude_Preview__preview_resize({ serverId, width: 1024, height: 800 })
mcp__Claude_Preview__preview_inspect({ serverId, selector: ".post .body", property: "font-size" })
```

Expected: `24px` (Desktop tier kicks in at 1024).

```
mcp__Claude_Preview__preview_resize({ serverId, width: 360, height: 800 })
mcp__Claude_Preview__preview_eval({ serverId, expression: "getComputedStyle(document.documentElement).getPropertyValue('--canvas-pad-x').trim()" })
```

Expected: `"24px"`.

Confirm Mobile renders without errors (still has bottom-rail and centered routes — those flip in Task 3):

```
mcp__Claude_Preview__preview_resize({ serverId, width: 360, height: 800 })
mcp__Claude_Preview__preview_eval({ serverId, expression: "window.location.hash = '#/'; new Promise(r => setTimeout(r, 400));" })
mcp__Claude_Preview__preview_screenshot({ serverId })
```

Expected: wordmark at 72px bottom-left. Bottom-horizontal nav with stepped 12px link size. About route still centered (will change in Task 3).

- [ ] **Step 3: Commit**

```bash
git add index.html
git commit -m "$(cat <<'EOF'
Responsive: move Mobile breakpoint to 1023; step Mobile type + canvas

Replaces @media (max-width: 900px) with (max-width: 1023px),
the content-derived threshold where the rotated rail and post body
at target measure can no longer coexist.

Inside the block, swaps clamp() type values for stepped Mobile
sizes via :root token overrides (so per-element font-size rules
are no longer needed), and adds fixed 24px canvas tokens.

Layout rules (bottom-horizontal rail, centered about/blog/socials,
fade masks on .scroll) are carried over unchanged — Task 3 flips
the layout to document-scroll + top-anchored; Task 4 replaces the
bottom-rail with a hamburger overlay.

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
EOF
)"
```

---

## Task 3: Restructure Mobile layouts (document scroll, top-anchored, no fade)

**Goal:** Mobile abandons three load-bearing Desktop patterns: the `.scroll` fixed-inset container (Work, Post), vertical centering on About/Blog/Socials, and the fade masks. Mobile becomes a normal document — content scrolls with the body, routes flow top-to-bottom. Bottom-horizontal rail stays in place for navigation (replaced in Task 4).

**Files:**
- Modify: `index.html` — inside the existing `@media (max-width: 1023px)` block from Task 2.

- [ ] **Step 1: Add Mobile layout overrides to the existing Mobile `@media` block**

Inside the `@media (max-width: 1023px){ ... }` block, AFTER the `:root{ ... }` and BEFORE the `.rail{ top: auto; ... }` legacy rail rule, insert:

```css
    /* Scroll containers (Work, Post) drop the fixed-inset model on
       Mobile. The page is a regular document — body scrolls. The
       fade mask would eat ~30% of a phone viewport and is removed.
       top-spacer / bottom-spacer become normal page padding. */
    .scroll{
      position: static;
      inset: auto;
      overflow: visible;
      mask-image: none;
      -webkit-mask-image: none;
    }
    .top-spacer,
    .bottom-spacer{ height: var(--space-md); }

    /* Centered routes (About, Blog, Socials) lose vertical centering.
       At Mobile, short viewports squeeze the centered model — content
       reads better top-anchored. The padding rule below already handles
       horizontal symmetry; this rule adds the layout flip. */
    .about, .blog, .socials{
      min-height: 0;
      display: block;
    }
```

The final Mobile `@media` block should now look like this in full:

```css
  /* --- MOBILE (≤1023px) --- type, canvas, layout overrides --- */
  @media (max-width: 1023px){
    :root{
      --fs-micro:    11px;
      --fs-meta:     12px;
      --fs-link:     12px;
      --fs-prose:    18px;
      --fs-dek:      19px;
      --fs-h1-page:  64px;
      --fs-h1-post:  52px;
      --fs-hero:     72px;

      --canvas-pad-x:  24px;
      --canvas-gutter: 24px;
    }

    .ben{ right: auto; }

    .scroll{
      position: static;
      inset: auto;
      overflow: visible;
      mask-image: none;
      -webkit-mask-image: none;
    }
    .top-spacer,
    .bottom-spacer{ height: var(--space-md); }

    .about, .blog, .socials{
      min-height: 0;
      display: block;
    }

    /* Bottom-horizontal Mobile rail (legacy — replaced by hamburger in Task 4). */
    .rail{
      top: auto; bottom: 1.4vw; right: auto; left: 50%;
      transform: translateX(-50%) rotate(0deg);
      transform-origin: center;
      gap: 1.6em;
    }

    .entry{ padding-bottom: var(--space-md); }
    .entry h2{ margin-bottom: var(--space-xs); }
    .entry .meta{ flex-direction: column; gap: var(--space-xs); }

    .about, .blog, .socials{ padding: var(--space-lg) var(--canvas-pad-x); }
    .post{ padding: 0 var(--canvas-pad-x); }
  }
```

(Note: `.about, .blog, .socials` appears twice — once for the layout-flip (`min-height: 0; display: block`), once for the padding. Keep them separate for readability; CSS merges them.)

- [ ] **Step 2: Verify Mobile layouts**

At 360px viewport, walk each route:

```
mcp__Claude_Preview__preview_resize({ serverId, width: 360, height: 800 })
mcp__Claude_Preview__preview_eval({ serverId, expression: "window.location.hash = '#/work'; new Promise(r => setTimeout(r, 400));" })
mcp__Claude_Preview__preview_screenshot({ serverId })
```

Expected: Work scrolls naturally with the body. Section labels and entries stack top-to-bottom. No fade mask. Top spacer is now 36px (~`--space-md`).

```
mcp__Claude_Preview__preview_eval({ serverId, expression: "window.location.hash = '#/about'; new Promise(r => setTimeout(r, 400));" })
mcp__Claude_Preview__preview_screenshot({ serverId })
```

Expected: About is top-anchored. H1 appears at top with padding, body paragraph below. No vertical centering.

```
mcp__Claude_Preview__preview_eval({ serverId, expression: "window.location.hash = '#/blog'; new Promise(r => setTimeout(r, 400));" })
mcp__Claude_Preview__preview_screenshot({ serverId })
```

Expected: Blog is top-anchored. H1 + list of posts.

```
mcp__Claude_Preview__preview_eval({ serverId, expression: "window.location.hash = '#/post/dns-resolver-weekend'; new Promise(r => setTimeout(r, 400));" })
mcp__Claude_Preview__preview_screenshot({ serverId })
```

Expected: Post scrolls naturally. No fade mask. Body reads full width minus 24px margins.

Confirm Desktop is still working correctly (rotated rail, centered about, etc.):

```
mcp__Claude_Preview__preview_resize({ serverId, width: 1280, height: 800 })
mcp__Claude_Preview__preview_eval({ serverId, expression: "window.location.hash = '#/about'; new Promise(r => setTimeout(r, 400));" })
mcp__Claude_Preview__preview_screenshot({ serverId })
```

Expected: About vertically centered, rotated rail at right.

Confirm bottom-horizontal Mobile rail still functions (will be replaced in Task 4):

```
mcp__Claude_Preview__preview_resize({ serverId, width: 360, height: 800 })
mcp__Claude_Preview__preview_eval({ serverId, expression: "document.querySelector('.rail').getBoundingClientRect().top > window.innerHeight / 2" })
```

Expected: `true` (rail is in the bottom half of viewport).

- [ ] **Step 3: Commit**

```bash
git add index.html
git commit -m "$(cat <<'EOF'
Responsive: restructure Mobile layouts (document scroll, top-anchored, no fade)

Mobile abandons three Desktop-only patterns:

  1. .scroll fixed-inset container → static document scroll
  2. Centered routes (about/blog/socials) → top-anchored
  3. Fade masks → removed (would eat ~30% of phone viewports)

Top / bottom spacers shrink to --space-md (36px). Body scroll is
now the document scroll; the wordmark and rail remain fixed.

Bottom-horizontal Mobile rail unchanged in this commit — replaced
by the hamburger overlay in the next task.

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
EOF
)"
```

---

## Task 4: Replace Mobile bottom-rail with hamburger overlay (markup + styles + JS)

**Goal:** Swap the bottom-horizontal Mobile rail for a hamburger overlay. A `<button>` with an SVG three-line icon sits fixed top-right on Mobile. Tapping it reveals the existing `.rail` element as a full-viewport overlay (paper gradient still visible, five Archivo Black links vertically centered). Toggle is wired: tap to open/close, tap any link to navigate + auto-close, Escape closes, focus traps inside the overlay while open, body scroll locks.

**Files:**
- Modify: `index.html` — add `<button class="menu-toggle">` markup before `<nav class="rail">` in `<body>`; add `id="primary-nav"` to the existing `<nav class="rail">`; add CSS for the toggle and the overlay state inside the existing Mobile `@media` block (replacing the bottom-rail styles); add a new inline `<script>` block for the interactivity.

- [ ] **Step 1: Add the toggle button markup**

Find in `<body>` (around lines 637–645):

```html
<body data-page="home">

<nav class="rail" aria-label="Primary">
  <a href="#/"        data-route="home">Home</a>
  <a href="#/work"    data-route="work">Work</a>
  <a href="#/about"   data-route="about">About</a>
  <a href="#/blog"    data-route="blog">Blog</a>
  <a href="#/socials" data-route="socials">Socials</a>
</nav>
```

Replace with:

```html
<body data-page="home">

<button class="menu-toggle"
        type="button"
        aria-label="Open menu"
        aria-expanded="false"
        aria-controls="primary-nav">
  <svg class="menu-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <line class="menu-line menu-line--top"    x1="3" y1="6"  x2="21" y2="6"  />
    <line class="menu-line menu-line--middle" x1="3" y1="12" x2="21" y2="12" />
    <line class="menu-line menu-line--bottom" x1="3" y1="18" x2="21" y2="18" />
  </svg>
</button>

<nav id="primary-nav" class="rail" aria-label="Primary">
  <a href="#/"        data-route="home">Home</a>
  <a href="#/work"    data-route="work">Work</a>
  <a href="#/about"   data-route="about">About</a>
  <a href="#/blog"    data-route="blog">Blog</a>
  <a href="#/socials" data-route="socials">Socials</a>
</nav>
```

Two changes: a new `<button class="menu-toggle">` with the inline SVG icon, and `id="primary-nav"` added to the existing `<nav>` so the button's `aria-controls` can reference it.

- [ ] **Step 2: Add CSS for the toggle button**

In the `<style>` block, just BEFORE the `/* ================================================ RESPONSIVE TIERS */` comment (where the Large media query begins), insert:

```css
  /* ================================================ MENU TOGGLE
     Mobile-only hamburger button. Hidden on Desktop+Large by the
     default `display: none` here — the Mobile media query re-displays
     it. The SVG draws three horizontal lines that morph to an X
     when the button is in its open state (aria-expanded="true"). */
  .menu-toggle{
    display: none;
    position: fixed;
    top: calc(env(safe-area-inset-top, 0px) + 12px);
    right: 12px;
    z-index: 6;        /* above grain (5), above rail/overlay */
    width: 44px;
    height: 44px;
    padding: 10px;
    background: transparent;
    border: 0;
    cursor: pointer;
    color: var(--ink);
    -webkit-tap-highlight-color: transparent;
  }
  .menu-toggle:focus-visible{
    outline: 2px solid currentColor;
    outline-offset: 2px;
  }
  .menu-icon{
    display: block;
    width: 100%;
    height: 100%;
  }
  .menu-line{
    stroke: currentColor;
    stroke-width: 2px;
    stroke-linecap: round;
    transform-origin: center;
    transition:
      transform var(--dur) var(--ease),
      opacity   var(--dur) var(--ease);
  }
  /* Open state — three lines morph to X. Top line drops 6px (from
     y=6 to y=12) and rotates +45°; bottom rises 6px and rotates -45°;
     middle fades. */
  .menu-toggle[aria-expanded="true"] .menu-line--top{
    transform: translateY(6px) rotate(45deg);
  }
  .menu-toggle[aria-expanded="true"] .menu-line--middle{
    opacity: 0;
  }
  .menu-toggle[aria-expanded="true"] .menu-line--bottom{
    transform: translateY(-6px) rotate(-45deg);
  }
```

- [ ] **Step 3: Replace bottom-rail Mobile styles with overlay styles**

In the existing Mobile `@media (max-width: 1023px){ ... }` block, find the bottom-horizontal `.rail` rule:

```css
    /* Bottom-horizontal Mobile rail (legacy — replaced by hamburger in Task 4). */
    .rail{
      top: auto; bottom: 1.4vw; right: auto; left: 50%;
      transform: translateX(-50%) rotate(0deg);
      transform-origin: center;
      gap: 1.6em;
    }
```

Replace with:

```css
    /* Show the hamburger toggle. */
    .menu-toggle{ display: block; }

    /* Hamburger overlay: the rail becomes a full-viewport menu when
       the toggle is open. Paper gradient stays visible — no scrim,
       no blur. Five links vertically centered in Archivo Black caps
       at 32px (a step up from --fs-link, still labels-voice). */
    .rail{
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      gap: var(--space-md);
      position: fixed;
      inset: 0;
      z-index: 4;        /* above page content, below grain (5) and toggle (6) */
      top: 0;
      right: 0;
      transform: none;
      font-size: 32px;
      letter-spacing: var(--ls-caps-wide);
      opacity: 0;
      visibility: hidden;
      transition:
        opacity    var(--dur) var(--ease),
        visibility 0s linear var(--dur);
    }
    body[data-menu-open="true"] .rail{
      opacity: 1;
      visibility: visible;
      transition:
        opacity    var(--dur) var(--ease),
        visibility 0s linear 0s;
    }
    .rail a{
      padding: var(--space-xs) var(--space-sm);
    }
```

(`top: 0` and `right: 0` are explicit because the default `.rail` rule sets `top: 50%; right: 2vw;` — we need to override both. `transform: none` overrides the rotate/translate.)

- [ ] **Step 4: Add the menu interactivity script**

In `index.html`, find the existing CLICK FLASH script block (around line 856):

```html
<!-- ==================== CLICK FLASH ==================== -->
<script>
(function () {
  const DUR_MS = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dur'));
  // Delegated so it survives every route render — links inside #page
  // are wiped on navigation, but this listener lives on the document.
  document.addEventListener('click', function (e) {
    const a = e.target.closest('a[href]');
    if (!a) return;
    a.classList.add('clicked');
    setTimeout(function () { a.classList.remove('clicked'); }, DUR_MS);
  });
})();
</script>
```

Add a NEW `<script>` block immediately AFTER it:

```html
<!-- ==================== MENU TOGGLE ==================== -->
<script>
(function () {
  const toggle = document.querySelector('.menu-toggle');
  const rail   = document.getElementById('primary-nav');
  const body   = document.body;
  if (!toggle || !rail) return;

  function setOpen(open) {
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    body.dataset.menuOpen = open ? 'true' : 'false';
    // Lock body scroll while overlay is open so swipes don't drag the
    // page underneath. Restored when closed.
    body.style.overflow = open ? 'hidden' : '';
    if (open) {
      const firstLink = rail.querySelector('a');
      if (firstLink) firstLink.focus();
    } else {
      toggle.focus();
    }
  }

  toggle.addEventListener('click', function () {
    const isOpen = toggle.getAttribute('aria-expanded') === 'true';
    setOpen(!isOpen);
  });

  // Tap any nav link → router navigates; auto-close overlay.
  rail.addEventListener('click', function (e) {
    if (e.target.closest('a[href]')) setOpen(false);
  });

  // Escape closes when overlay is open.
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
      setOpen(false);
    }
  });

  // Focus trap: when overlay is open, Tab cycles within toggle + links.
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Tab') return;
    if (toggle.getAttribute('aria-expanded') !== 'true') return;
    const focusables = [toggle, ...rail.querySelectorAll('a')];
    const first = focusables[0];
    const last  = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });

  // If the viewport grows past Mobile (rotation, window resize), close
  // any stale open-state and clear body scroll lock.
  const desktopMQ = window.matchMedia('(min-width: 1024px)');
  desktopMQ.addEventListener('change', function (e) {
    if (e.matches && toggle.getAttribute('aria-expanded') === 'true') {
      setOpen(false);
    }
  });
})();
</script>
```

- [ ] **Step 5: Verify hamburger overlay end-to-end**

Toggle visibility at the right tiers:

```
mcp__Claude_Preview__preview_resize({ serverId, width: 360, height: 800 })
mcp__Claude_Preview__preview_eval({ serverId, expression: "window.location.hash = '#/'; new Promise(r => setTimeout(r, 400));" })
mcp__Claude_Preview__preview_screenshot({ serverId })
```

Expected: hamburger icon top-right. Wordmark bottom-left. No rotated rail. No bottom-horizontal nav.

```
mcp__Claude_Preview__preview_resize({ serverId, width: 1280, height: 800 })
mcp__Claude_Preview__preview_screenshot({ serverId })
```

Expected: rotated rail at right. No hamburger.

Open the overlay:

```
mcp__Claude_Preview__preview_resize({ serverId, width: 360, height: 800 })
mcp__Claude_Preview__preview_click({ serverId, selector: ".menu-toggle" })
mcp__Claude_Preview__preview_screenshot({ serverId })
```

Expected: full-viewport overlay with five links vertically centered (Home/Work/About/Blog/Socials), paper gradient still visible, hamburger morphed to X.

Tap a link, confirm navigation + auto-close:

```
mcp__Claude_Preview__preview_click({ serverId, selector: ".rail a[data-route='about']" })
mcp__Claude_Preview__preview_eval({ serverId, expression: "location.hash" })
mcp__Claude_Preview__preview_eval({ serverId, expression: "document.querySelector('.menu-toggle').getAttribute('aria-expanded')" })
```

Expected: `"#/about"` and `"false"`.

Escape closes:

```
mcp__Claude_Preview__preview_click({ serverId, selector: ".menu-toggle" })
mcp__Claude_Preview__preview_eval({ serverId, expression: "document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); 'ok'" })
mcp__Claude_Preview__preview_eval({ serverId, expression: "document.querySelector('.menu-toggle').getAttribute('aria-expanded')" })
```

Expected: `"false"`.

Body scroll lock:

```
mcp__Claude_Preview__preview_click({ serverId, selector: ".menu-toggle" })
mcp__Claude_Preview__preview_eval({ serverId, expression: "document.body.style.overflow" })
```

Expected: `"hidden"`.

```
mcp__Claude_Preview__preview_eval({ serverId, expression: "document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); document.body.style.overflow" })
```

Expected: `""` (cleared).

Viewport-grow auto-close:

```
mcp__Claude_Preview__preview_click({ serverId, selector: ".menu-toggle" })
mcp__Claude_Preview__preview_resize({ serverId, width: 1280, height: 800 })
mcp__Claude_Preview__preview_eval({ serverId, expression: "document.querySelector('.menu-toggle').getAttribute('aria-expanded')" })
```

Expected: `"false"`.

Console clean:

```
mcp__Claude_Preview__preview_console_logs({ serverId })
```

Expected: no errors or warnings.

- [ ] **Step 6: Commit**

```bash
git add index.html
git commit -m "$(cat <<'EOF'
Responsive: Mobile hamburger overlay (markup + styles + JS)

Replaces the bottom-horizontal Mobile rail with a hamburger button
in the top-right corner that opens the existing .rail as a full-
viewport overlay. Paper gradient remains visible — no scrim — and
five links sit vertically centered as 32px Archivo Black caps.

Toggle wired up via inline IIFE: click opens/closes, link-click
auto-closes (router navigates as usual), Escape closes, focus traps
within toggle + links while open, body scroll locks, viewport-grow
past 1024px also auto-closes.

The SVG icon morphs to an X on open via existing --dur / --ease.

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
EOF
)"
```

---

## Task 5: Final cross-viewport verification

**Goal:** Walk every route at every key viewport. Catch regressions in the rotated rail, post-body measure at the 1024 floor, wordmark sizing at each tier, and Mobile interaction flows.

**Files:** None modified (verification only — commit only if fixes were needed).

- [ ] **Step 1: Per-viewport screenshots, every route**

For each viewport in (360, 768, 1024, 1200, 1599, 1600, 1920) and each route in (home, work, about, blog, socials, post/dns-resolver-weekend), navigate and screenshot:

```
mcp__Claude_Preview__preview_resize({ serverId, width: 360, height: 800 })
mcp__Claude_Preview__preview_eval({ serverId, expression: "window.location.hash = '#/'; new Promise(r => setTimeout(r, 400));" })
mcp__Claude_Preview__preview_screenshot({ serverId })
```

(Repeat for each width × route pair.)

What to look for:

- **360px (Mobile floor):** Home wordmark fits without clipping. Hamburger top-right. About/Blog/Socials top-anchored, scroll naturally. Post body fills column at ~17ch.
- **768px (mid-Mobile / iPad portrait):** Layout identical to 360 but with more breathing room. Entry body caps at 42ch.
- **1024px (Desktop floor):** Rotated rail returns. 70/30 canvas. Post body hits ~63ch. Wordmark at 160px fits in hero box.
- **1200px (mid-Desktop):** Everything reads comfortably. Body at full 63ch.
- **1599px (top of Desktop):** Same as 1024 tier-side (body 24px, wordmark 160px). Lots of breathing room.
- **1600px (Large floor):** Type snaps up. Body 28px, wordmark 240px.
- **1920px:** Same Large tier sizes. More canvas breathing room.

- [ ] **Step 2: Tier-transition snap check**

```
mcp__Claude_Preview__preview_resize({ serverId, width: 1023, height: 800 })
mcp__Claude_Preview__preview_eval({ serverId, expression: "window.location.hash = '#/post/dns-resolver-weekend'; new Promise(r => setTimeout(r, 400));" })
mcp__Claude_Preview__preview_inspect({ serverId, selector: ".post .body", property: "font-size" })
```

Expected: `18px`.

```
mcp__Claude_Preview__preview_resize({ serverId, width: 1024, height: 800 })
mcp__Claude_Preview__preview_inspect({ serverId, selector: ".post .body", property: "font-size" })
```

Expected: `24px`.

```
mcp__Claude_Preview__preview_resize({ serverId, width: 1599, height: 800 })
mcp__Claude_Preview__preview_inspect({ serverId, selector: ".post .body", property: "font-size" })
```

Expected: `24px`.

```
mcp__Claude_Preview__preview_resize({ serverId, width: 1600, height: 900 })
mcp__Claude_Preview__preview_inspect({ serverId, selector: ".post .body", property: "font-size" })
```

Expected: `28px`.

- [ ] **Step 3: Mobile overlay end-to-end flow for every route**

```
mcp__Claude_Preview__preview_resize({ serverId, width: 360, height: 800 })
mcp__Claude_Preview__preview_eval({ serverId, expression: "window.location.hash = '#/'; new Promise(r => setTimeout(r, 400));" })
```

For each route in (`work`, `about`, `blog`, `socials`, `home`):

```
mcp__Claude_Preview__preview_click({ serverId, selector: ".menu-toggle" })
mcp__Claude_Preview__preview_click({ serverId, selector: ".rail a[data-route='work']" })
mcp__Claude_Preview__preview_eval({ serverId, expression: "[location.hash, document.querySelector('.menu-toggle').getAttribute('aria-expanded')]" })
```

(Substitute `work` for each route.)

Expected per route: hash matches the route; `aria-expanded` is `"false"` (overlay closed); route content visible.

- [ ] **Step 4: A11y spot-checks**

Reduced motion (already handled by the global `prefers-reduced-motion` rule at the bottom of the stylesheet — confirm nothing in the new code overrides it):

```
mcp__Claude_Preview__preview_eval({ serverId, expression: "window.matchMedia('(prefers-reduced-motion: reduce)').matches" })
```

(The harness reports current preference; visually confirm hamburger morph and overlay fade are near-instant when reduced-motion is on.)

Console clean across all routes:

```
mcp__Claude_Preview__preview_console_logs({ serverId })
```

Expected: no errors or warnings.

- [ ] **Step 5: Commit (only if fixes were needed)**

If everything passed, no commit needed — Task 4's commit closes the work. If small fixes were applied during verification, commit them with a descriptive message:

```bash
git add index.html
git commit -m "$(cat <<'EOF'
Responsive: verification fixes

[Describe the specific fixes here based on what verification uncovered.]

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
EOF
)"
```

---

## Done

The responsive redesign is complete:

- Three tiers replace fluid `clamp()` resize — text snaps once at 1024 and 1600
- Canvas tokens stepped (24px Mobile; 5vw / 22vw Desktop+Large)
- Mobile routes are document-scroll, top-anchored, no fade masks
- Mobile nav is a hamburger overlay; rotated rail is Desktop+Large only
- `index.html` is the only file touched
