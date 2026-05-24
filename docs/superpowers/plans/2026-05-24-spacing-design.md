# Spacing System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Spec:** `docs/superpowers/specs/2026-05-24-spacing-design.md`

**Goal:** Replace the project's two unrelated spacing vocabularies with one `rem`-based scale plus two viewport-bound canvas tokens, route by route, with visual verification between commits.

**Architecture:** All edits live in `index.html` `<style>` block. Strategy is *add new alongside old → migrate references zone by zone → delete old once references are gone*. Each task is one commit; the page renders correctly at every commit boundary. No tests exist (static SPA); verification is the Claude Preview MCP — screenshot + computed-style inspect per route.

**Tech Stack:** Vanilla CSS custom properties, `rem` for spacing, `vw` for canvas composition. Preview server: `python3 -m http.server 8766` via `.claude/launch.json` (already configured).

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

Expected: `On branch main`, nothing to commit beyond the existing untracked `.claude/`.

---

## Task 1: Add new tokens alongside old (no visible change)

**Goal:** Introduce the new `rem` spacing scale and canvas tokens, set the `html` font-size anchor, leave every existing token in place. The page must render identically.

**Files:**
- Modify: `index.html` — `:root` block (lines ~27–86) and the global element reset (`*` rule around line 88)

- [ ] **Step 1: Anchor `html` to 18px**

The existing rule resets margins/padding/box-sizing but doesn't set font-size on `html`. Add it so `1rem = 18px = 1em on body`.

Edit `index.html`:

Find:
```css
  *{ box-sizing:border-box; margin:0; padding:0; }
  body{
    color: var(--ink);
    min-height: 100vh;
    overflow-x: hidden;
    position: relative;
    background-color: var(--sun);
    background-image: var(--bg-gradient);
    background-repeat: no-repeat;
    background-size: 100% 100%;
    background-attachment: fixed;
    font-family: 'Newsreader', Georgia, serif;
    font-size: 18px;
    line-height: 1.55;
  }
```

Replace with:
```css
  *{ box-sizing:border-box; margin:0; padding:0; }
  html{ font-size: 18px; }  /* anchor for rem-based spacing scale */
  body{
    color: var(--ink);
    min-height: 100vh;
    overflow-x: hidden;
    position: relative;
    background-color: var(--sun);
    background-image: var(--bg-gradient);
    background-repeat: no-repeat;
    background-size: 100% 100%;
    background-attachment: fixed;
    font-family: 'Newsreader', Georgia, serif;
    font-size: 1rem;
    line-height: 1.55;
  }
```

- [ ] **Step 2: Add new tokens inside `:root`**

Inside the existing `:root{ ... }` block, locate the spacing-scale comment header and replace the whole spacing section. Currently:

```css
    /* Spacing scale (horizontal vw ramp). */
    --space-1: 0.6vw;
    --space-2: 1.4vw;
    --space-3: 3vw;
    --space-4: 5vw;
    --space-5: 9vw;
    /* Vertical equivalent — route block padding. */
    --space-v-3: 12vh;
    --space-v-4: 14vh;
```

Replace with (old tokens kept for now — every other reference still works):

```css
    /* === SPACING SCALE (rem-based, anchored to html 18px) ===
       One ramp, used horizontally and vertically. Every gap is a
       multiple of body type. Each step is 2× the last. */
    --space-xs:   0.5rem;   /*   9px — hairline, inline gaps */
    --space-sm:   1rem;     /*  18px — component-internal */
    --space-md:   2rem;     /*  36px — heading → body, sibling gaps */
    --space-lg:   4rem;     /*  72px — between sections within a route */
    --space-xl:   8rem;     /* 144px — major region breaks */
    --space-2xl:  12rem;    /* 216px — page edges, scroll-route inset */

    /* === CANVAS COMPOSITION (viewport-bound) ===
       The 70/30 page split — composition rule about dividing canvas,
       not a rhythm rule about text. Stays in vw on purpose. */
    --canvas-pad-x:  5vw;   /* left content edge */
    --canvas-gutter: 30vw;  /* right gutter (rail lives here) */

    /* Legacy tokens — removed in Task 6 once nothing references them. */
    --space-1: 0.6vw;
    --space-2: 1.4vw;
    --space-3: 3vw;
    --space-4: 5vw;
    --space-5: 9vw;
    --space-v-3: 12vh;
    --space-v-4: 14vh;
```

The `--pad-x`, `--page-gutter`, `--pad-r` declarations a few lines above stay untouched in this task.

- [ ] **Step 3: Visually verify nothing changed**

Run, in order:

```
mcp__Claude_Preview__preview_eval({ serverId, expression: "window.location.hash = '#/'; window.location.reload();" })
```

Wait ~400ms, then screenshot home, work, about, blog, socials, post — comparing each against the screenshots taken during the audit. Use:

```
mcp__Claude_Preview__preview_eval({ serverId, expression: "window.location.hash = '#/work'; new Promise(r => setTimeout(r, 400));" })
mcp__Claude_Preview__preview_screenshot({ serverId })
```

(repeat for `#/about`, `#/blog`, `#/socials`, `#/post/dns-resolver-weekend`)

Expected: every page identical to its audit screenshot. Console clean.

Also confirm `getComputedStyle(document.documentElement).getPropertyValue('--space-xs')` returns `'0.5rem'`:

```
mcp__Claude_Preview__preview_eval({ serverId, expression: "getComputedStyle(document.documentElement).getPropertyValue('--space-xs').trim()" })
```

Expected: `"0.5rem"`.

- [ ] **Step 4: Commit**

```bash
git add index.html
git commit -m "$(cat <<'EOF'
Spacing: introduce rem-based scale and canvas tokens

Adds --space-xs..--space-2xl (rem ramp) and --canvas-pad-x /
--canvas-gutter (vw composition) alongside the existing tokens.
Anchors html { font-size: 18px } so 1rem = body type. No
visible change; the next tasks migrate references.

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
EOF
)"
```

---

## Task 2: Migrate scroll plumbing + Work route

**Goal:** Move every spacing reference under `.scroll`, `.top-spacer`, `.bottom-spacer`, `.section-label`, `.entry`, `.entry .meta`, `.entry .body`, `.entry .body .link` onto the new tokens. Plus equalize the fade mask to match the spacer.

**Files:**
- Modify: `index.html` — lines ~220–301 (`.scroll` through `.entry .body .link::after`)

- [ ] **Step 1: Migrate `.scroll` fade mask**

Find:
```css
  .scroll{
    position: fixed;
    inset: 0;
    overflow-y: auto;
    overflow-x: hidden;
    z-index: 1;
    mask-image: linear-gradient(
      to bottom,
      transparent 0,
      #000 16vh,
      #000 calc(100% - 12vh),
      transparent 100%
    );
    scrollbar-width: none;
  }
```

Replace with:
```css
  .scroll{
    position: fixed;
    inset: 0;
    overflow-y: auto;
    overflow-x: hidden;
    z-index: 1;
    /* Fade length equals spacer height (--space-2xl) so the first
       piece of content emerges from the fade exactly when the spacer
       ends. */
    mask-image: linear-gradient(
      to bottom,
      transparent 0,
      #000 var(--space-2xl),
      #000 calc(100% - var(--space-2xl)),
      transparent 100%
    );
    scrollbar-width: none;
  }
```

- [ ] **Step 2: Migrate `.top-spacer` and `.bottom-spacer`**

Find:
```css
  .top-spacer{    height: clamp(160px, 22vh, 280px); }
  .bottom-spacer{ height: clamp(140px, 20vh, 240px); }
```

Replace with:
```css
  .top-spacer,
  .bottom-spacer{ height: var(--space-2xl); }
```

- [ ] **Step 3: Migrate `.section-label`**

Find:
```css
  .section-label{
    padding: var(--space-5) var(--pad-r) var(--space-2) var(--pad-x);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: var(--fs-meta);
    letter-spacing: var(--ls-caps-wide);
    text-transform: uppercase;
    color: var(--ink-soft);
  }
  .top-spacer + .section-label{ padding-top: 0; }
  .entry + .section-label{ padding-top: var(--space-4); }
```

Replace with:
```css
  .section-label{
    padding: var(--space-xl) var(--pad-r) var(--space-sm) var(--pad-x);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: var(--fs-meta);
    letter-spacing: var(--ls-caps-wide);
    text-transform: uppercase;
    color: var(--ink-soft);
  }
  .top-spacer + .section-label{ padding-top: 0; }
  .entry + .section-label{ padding-top: var(--space-lg); }
```

(Canvas tokens `--pad-r` / `--pad-x` are migrated in Task 5; leaving them for now keeps this task small.)

- [ ] **Step 4: Migrate `.entry` padding**

Find:
```css
  .entry{
    padding: var(--space-2) var(--pad-r) var(--space-3) var(--pad-x);
    display: grid;
    grid-template-columns: repeat(12, 1fr);
    column-gap: 1.5vw;
    row-gap: 0;
    position: relative;
  }
  .entry:last-of-type{ padding-bottom: 2vw; }
```

Replace with:
```css
  .entry{
    padding: var(--space-sm) var(--pad-r) var(--space-md) var(--pad-x);
    display: grid;
    grid-template-columns: repeat(12, 1fr);
    column-gap: 1.5vw;
    row-gap: 0;
    position: relative;
  }
  .entry:last-of-type{ padding-bottom: var(--space-md); }
```

- [ ] **Step 5: Migrate `.entry .meta`**

Find:
```css
  .entry .meta{
    grid-column: 1 / span 12;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 1.6em;
    margin-bottom: var(--space-1);
    font-family: 'Newsreader', Georgia, serif;
    font-style: italic;
    font-size: var(--fs-prose);
    color: var(--ink-dim);
  }
```

Replace with:
```css
  .entry .meta{
    grid-column: 1 / span 12;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-md);
    margin-bottom: var(--space-xs);
    font-family: 'Newsreader', Georgia, serif;
    font-style: italic;
    font-size: var(--fs-prose);
    color: var(--ink-dim);
  }
```

- [ ] **Step 6: Migrate `.entry .body`**

Find:
```css
  .entry .body{
    grid-column: 1 / span 7;
    display: flex;
    flex-direction: column;
    gap: 0.7em;
  }
```

Replace with:
```css
  .entry .body{
    grid-column: 1 / span 7;
    display: flex;
    flex-direction: column;
    gap: var(--space-sm);
  }
```

- [ ] **Step 7: Migrate `.entry .body .link`**

Find:
```css
  .entry .body .link{
    font-family: 'Archivo Black', system-ui, sans-serif;
    font-size: var(--fs-link);
    letter-spacing: var(--ls-caps-wide);
    text-transform: uppercase;
    display: inline-block;
    align-self: start;
    margin-top: 0.6em;
  }
```

Replace with:
```css
  .entry .body .link{
    font-family: 'Archivo Black', system-ui, sans-serif;
    font-size: var(--fs-link);
    letter-spacing: var(--ls-caps-wide);
    text-transform: uppercase;
    display: inline-block;
    align-self: start;
    margin-top: var(--space-xs);
  }
```

- [ ] **Step 8: Visually verify Work + Post**

```
mcp__Claude_Preview__preview_eval({ serverId, expression: "window.location.hash = '#/work'; new Promise(r => setTimeout(r, 400));" })
mcp__Claude_Preview__preview_screenshot({ serverId })
```

Then post:
```
mcp__Claude_Preview__preview_eval({ serverId, expression: "window.location.hash = '#/post/dns-resolver-weekend'; new Promise(r => setTimeout(r, 400));" })
mcp__Claude_Preview__preview_screenshot({ serverId })
```

Expected:
- Top spacer above EXPERIENCE label looks roughly the same height as before (12rem = 216px ≈ today's 160–240px range).
- Bottom of scroll matches the top in feel.
- Section label "EXPERIENCE" sits a clear gap below the top fade, with a smaller gap above "netflix".
- Meta line (`2023 — Present  Senior Software Engineer`) inline gap looks slightly tighter than today (was `1.6em` of the meta's own 21px font ≈ 33px; now `--space-md` = 36px — actually slightly looser. Confirm acceptable.)
- Entry → entry gap (netflix body bottom → amazon h2 top) is roughly consistent across both entries.

Also verify computed styles:
```
mcp__Claude_Preview__preview_eval({ serverId, expression: "JSON.stringify({label:getComputedStyle(document.querySelector('.section-label')).padding, entry:getComputedStyle(document.querySelector('.entry')).padding, spacer:getComputedStyle(document.querySelector('.top-spacer')).height})" })
```

Expected: padding values resolve to 144px / 18px (label top/bottom), 18px / 36px (entry top/bottom), and spacer 216px.

- [ ] **Step 9: Commit**

```bash
git add index.html
git commit -m "$(cat <<'EOF'
Spacing: migrate Work route and scroll plumbing to new scale

Top/bottom spacers and scroll fade mask now share --space-2xl
so content emerges from the fade exactly when the spacer ends.
.section-label / .entry / .entry .meta / .entry .body / .link
references move onto --space-xs..--space-xl with the doubling
ramp. Canvas tokens (--pad-x, --pad-r) untouched here.

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
EOF
)"
```

---

## Task 3: Migrate About / Blog / Socials

**Goal:** Move the centered-route block padding, blog list gaps, and socials handle gap onto the new tokens.

**Files:**
- Modify: `index.html` — `.about, .blog, .socials` (lines ~318–323), `.blog li` block (~348–355), `.socials li a .handle` (~366–371)

- [ ] **Step 1: Migrate `.about, .blog, .socials` padding**

Find:
```css
  .about, .blog, .socials{
    min-height: 100vh;
    display: flex;
    align-items: center;
    padding: var(--space-v-4) var(--pad-r) var(--space-v-4) var(--pad-x);
  }
```

Replace with:
```css
  .about, .blog, .socials{
    min-height: 100vh;
    display: flex;
    align-items: center;
    /* --space-lg (not --space-2xl): centered routes need to fit
       within 100vh on common laptop heights (720–800px). Scroll
       routes use --space-2xl for their spacer because they can
       absorb arbitrary height; centered routes can't. */
    padding: var(--space-lg) var(--pad-r) var(--space-lg) var(--pad-x);
  }
```

Note: visible padding shows only when content + 2× padding exceeds 100vh. With `--space-lg` (72px × 2 = 144px total), About (content ~436px), Blog (~357px), and Socials (~305px) all fit at 720h and above.

- [ ] **Step 2: Migrate `.blog li`**

Find:
```css
  .blog li{
    display: grid;
    grid-template-columns: 8.5em 1fr;
    column-gap: 0;
    align-items: start;
    margin-bottom: 0.55em;
  }
  .blog li:last-child{ margin-bottom: 0; }
```

Replace with:
```css
  .blog li{
    display: grid;
    grid-template-columns: 8.5em 1fr;
    column-gap: 0;
    align-items: start;
    margin-bottom: var(--space-xs);
  }
  .blog li:last-child{ margin-bottom: 0; }
```

- [ ] **Step 3: Migrate `.socials li a .handle`**

Find:
```css
  .socials li a .handle{
    display: inline-block;
    margin-left: 0.5em;
    color: var(--ink-dim);
    font-style: italic;
  }
```

Replace with:
```css
  .socials li a .handle{
    display: inline-block;
    margin-left: var(--space-xs);
    color: var(--ink-dim);
    font-style: italic;
  }
```

- [ ] **Step 4: Visually verify About, Blog, Socials**

For each route:
```
mcp__Claude_Preview__preview_eval({ serverId, expression: "window.location.hash = '#/about'; new Promise(r => setTimeout(r, 400));" })
mcp__Claude_Preview__preview_screenshot({ serverId })
```

(repeat for `#/blog`, `#/socials`)

Expected:
- About: H1 "about" + paragraph block stays centered vertically; no visible change at desktop heights.
- Blog: H1 + 6-item list stays centered; list item gaps look ~9px (slightly tighter than today's ~10px, imperceptible).
- Socials: H1 + list stays centered; gap between name and handle (`Email  ben@charest.dev`) ≈ 9px.

- [ ] **Step 5: Commit**

```bash
git add index.html
git commit -m "$(cat <<'EOF'
Spacing: migrate About / Blog / Socials to new scale

Block padding moves to --space-2xl (same value the scroll routes
use for top/bottom spacers — every route now uses one number for
'distance from canvas edge'). List/handle gaps move to --space-xs.

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
EOF
)"
```

---

## Task 4: Migrate Post

**Goal:** Move every spacing reference in `h1.title`, `.dek`, `.post .body`, `.post .body h2`, `blockquote`, `pre`, and `.signoff` onto the new tokens.

**Files:**
- Modify: `index.html` — `h1.title` (~388–399), `.dek` (~401–410), `.post .body p` (~423), `.post .body h2` (~428–437), `blockquote` (~438–446), `pre` (~447–457), `.signoff` (~466–475)

- [ ] **Step 1: Migrate `h1.title` margin-bottom**

The negative margins on top/sides are the typographic mask-padding correction (spec calls these out as "kept"). Only the bottom margin changes.

Find:
```css
  h1.title{
    font-family: 'Drowner', Georgia, serif;
    font-weight: 400;
    font-size: var(--fs-h1-post);
    line-height: 0.92;
    letter-spacing: var(--ls-page);
    text-transform: lowercase;
    max-width: 14ch;
    padding: 0.25em;
    margin: -0.25em -0.25em 0.4em -0.25em;
    text-wrap: balance;
  }
```

Replace with:
```css
  h1.title{
    font-family: 'Drowner', Georgia, serif;
    font-weight: 400;
    font-size: var(--fs-h1-post);
    line-height: 0.92;
    letter-spacing: var(--ls-page);
    text-transform: lowercase;
    max-width: 14ch;
    padding: 0.25em;
    margin: -0.25em -0.25em var(--space-md) -0.25em;
    text-wrap: balance;
  }
```

- [ ] **Step 2: Migrate `.dek` margin-bottom**

Find:
```css
  .dek{
    font-family: 'Newsreader', Georgia, serif;
    font-style: italic;
    font-size: var(--fs-dek);
    line-height: 1.38;
    max-width: 32ch;
    color: rgba(10,10,10,0.78);
    margin-bottom: 5vh;
    text-wrap: pretty;
  }
```

Replace with:
```css
  .dek{
    font-family: 'Newsreader', Georgia, serif;
    font-style: italic;
    font-size: var(--fs-dek);
    line-height: 1.38;
    max-width: 32ch;
    color: rgba(10,10,10,0.78);
    margin-bottom: var(--space-md);
    text-wrap: pretty;
  }
```

- [ ] **Step 3: Migrate `.post .body p` margin-bottom**

Find:
```css
  .post .body p{ margin: 0 0 1em 0; text-wrap: pretty; }
```

Replace with:
```css
  .post .body p{ margin: 0 0 var(--space-sm) 0; text-wrap: pretty; }
```

- [ ] **Step 4: Migrate `.post .body h2`**

Find:
```css
  .post .body h2{
    font-family: 'Archivo Black', system-ui, sans-serif;
    font-size: var(--fs-meta);
    letter-spacing: var(--ls-caps-wide);
    text-transform: uppercase;
    font-weight: normal;
    margin: 2.4em 0 0.8em;
    padding-top: 1.2em;
    border-top: 1px solid rgba(10,10,10,0.35);
  }
```

Replace with:
```css
  .post .body h2{
    font-family: 'Archivo Black', system-ui, sans-serif;
    font-size: var(--fs-meta);
    letter-spacing: var(--ls-caps-wide);
    text-transform: uppercase;
    font-weight: normal;
    margin: var(--space-md) 0 var(--space-sm);
    padding-top: var(--space-sm);
    border-top: 1px solid rgba(10,10,10,0.35);
  }
```

- [ ] **Step 5: Migrate `.post .body blockquote`**

Find:
```css
  .post .body blockquote{
    font-style: italic;
    font-size: 1.15em;
    line-height: 1.4;
    margin: 1.4em 0;
    padding-left: 1.1em;
    border-left: 1px solid var(--ink);
    color: rgba(10,10,10,0.85);
  }
```

Replace with:
```css
  .post .body blockquote{
    font-style: italic;
    font-size: 1.15em;
    line-height: 1.4;
    margin: var(--space-md) 0;
    padding-left: 1.1em;
    border-left: 1px solid var(--ink);
    color: rgba(10,10,10,0.85);
  }
```

(`padding-left: 1.1em` is intentionally em-relative — it's the gap between the quote bar and italic text and should scale with the quote font. Out of scope.)

- [ ] **Step 6: Migrate `.post .body pre`**

Find:
```css
  .post .body pre{
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: 0.78em;
    line-height: 1.6;
    padding: 1em 1.1em;
    margin: 1em 0 1.4em;
    border-top: 1px solid rgba(10,10,10,0.55);
    border-bottom: 1px solid rgba(10,10,10,0.55);
    white-space: pre;
    overflow-x: auto;
  }
```

Replace with:
```css
  .post .body pre{
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: 0.78em;
    line-height: 1.6;
    padding: 1em 1.1em;
    margin: var(--space-sm) 0 var(--space-md);
    border-top: 1px solid rgba(10,10,10,0.55);
    border-bottom: 1px solid rgba(10,10,10,0.55);
    white-space: pre;
    overflow-x: auto;
  }
```

(Internal padding stays em-relative — it's gutter between code text and the bordered frame, sized to the code font.)

- [ ] **Step 7: Migrate `.signoff`**

Find:
```css
  .signoff{
    margin-top: 5vh;
    padding-top: 1.4em;
    border-top: 1px solid rgba(10,10,10,0.35);
    max-width: var(--measure-wide);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: var(--fs-meta);
    color: rgba(10,10,10,0.7);
    letter-spacing: 0.02em;
  }
```

Replace with:
```css
  .signoff{
    margin-top: var(--space-md);
    padding-top: var(--space-sm);
    border-top: 1px solid rgba(10,10,10,0.35);
    max-width: var(--measure-wide);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: var(--fs-meta);
    color: rgba(10,10,10,0.7);
    letter-spacing: 0.02em;
  }
```

- [ ] **Step 8: Visually verify Post**

```
mcp__Claude_Preview__preview_eval({ serverId, expression: "window.location.hash = '#/post/dns-resolver-weekend'; new Promise(r => setTimeout(r, 400));" })
mcp__Claude_Preview__preview_screenshot({ serverId })
```

Then scroll partway to see body + h2 + blockquote + signoff:
```
mcp__Claude_Preview__preview_eval({ serverId, expression: "document.querySelector('.scroll').scrollTo({top: 800, behavior: 'instant'});" })
mcp__Claude_Preview__preview_screenshot({ serverId })
mcp__Claude_Preview__preview_eval({ serverId, expression: "document.querySelector('.scroll').scrollTo({top: 1800, behavior: 'instant'});" })
mcp__Claude_Preview__preview_screenshot({ serverId })
```

Expected:
- H1 title → dek gap roughly the same (was 0.4em ≈ 39px, now 0.5rem = 9px from h1 + 36px from dek margin; net visually similar).
- Dek → body gap = 36px (was 36px). No change.
- Paragraph → h2 → paragraph rhythm: h2 has a horizontal rule above with a small gap, then the all-caps label, then the paragraph.
- Blockquote sits with a visible italic indent.
- Signoff lives below the last paragraph with a horizontal rule above.

- [ ] **Step 9: Commit**

```bash
git add index.html
git commit -m "$(cat <<'EOF'
Spacing: migrate Post route to new scale

Title bottom margin, dek bottom, body paragraphs, body h2 above
the horizontal rule, blockquote, pre, and signoff all move onto
the new --space-* tokens. The h2 rule + label cluster now uses
the same --space-sm gap above and below.

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
EOF
)"
```

---

## Task 5: Migrate canvas composition + wordmark equalize

**Goal:** Replace every reference to `var(--pad-x)`, `var(--pad-r)`, `var(--page-gutter)` with `var(--canvas-pad-x)` / `var(--canvas-gutter)`. Equalize the wordmark bottom inset (`4vw` → `5vw`, via `var(--canvas-pad-x)`).

**Files:**
- Modify: `index.html`
  - `:root` declarations of old layout tokens (lines ~38–42)
  - `.ben` (lines ~199–217)
  - `.section-label`, `.entry`, `.about/.blog/.socials`, `.post` paddings already-edited in Tasks 2–4 still reference `--pad-x` / `--pad-r`

- [ ] **Step 1: Migrate `.ben` (wordmark)**

Find:
```css
  .ben{
    position: fixed;
    left: calc(5vw - 0.25em);
    /* Cap the wordmark's layout box at the 70vw mark so it shares the
       same composition rule as every sub-page. */
    right: var(--page-gutter);
    bottom: calc(4vw - 0.25em);
    padding: 0.25em;
    color: var(--ink);
    font-weight: 400;
    line-height: 0.82;
    letter-spacing: var(--ls-hero);
    font-size: var(--fs-hero);
    text-align: left;
    user-select: none;
    z-index: 2;
    font-family: 'Drowner', Georgia, serif;
    white-space: pre-line;
  }
```

Replace with:
```css
  .ben{
    position: fixed;
    left: calc(var(--canvas-pad-x) - 0.25em);
    /* Cap the wordmark's layout box at the gutter so it shares the
       same composition rule as every sub-page. */
    right: var(--canvas-gutter);
    /* Bottom equalized to --canvas-pad-x (was 4vw). If the heavy
       letterform reads as sitting too low, retune with a comment. */
    bottom: calc(var(--canvas-pad-x) - 0.25em);
    padding: 0.25em;
    color: var(--ink);
    font-weight: 400;
    line-height: 0.82;
    letter-spacing: var(--ls-hero);
    font-size: var(--fs-hero);
    text-align: left;
    user-select: none;
    z-index: 2;
    font-family: 'Drowner', Georgia, serif;
    white-space: pre-line;
  }
```

- [ ] **Step 2: Migrate `.section-label` canvas references**

Find (now in its Task-2-edited state):
```css
  .section-label{
    padding: var(--space-xl) var(--pad-r) var(--space-sm) var(--pad-x);
```

Replace with:
```css
  .section-label{
    padding: var(--space-xl) var(--canvas-gutter) var(--space-sm) var(--canvas-pad-x);
```

- [ ] **Step 3: Migrate `.entry` canvas references**

Find:
```css
  .entry{
    padding: var(--space-sm) var(--pad-r) var(--space-md) var(--pad-x);
```

Replace with:
```css
  .entry{
    padding: var(--space-sm) var(--canvas-gutter) var(--space-md) var(--canvas-pad-x);
```

- [ ] **Step 4: Migrate `.about, .blog, .socials` canvas references**

Find:
```css
  .about, .blog, .socials{
    min-height: 100vh;
    display: flex;
    align-items: center;
    padding: var(--space-2xl) var(--pad-r) var(--space-2xl) var(--pad-x);
  }
```

Replace with:
```css
  .about, .blog, .socials{
    min-height: 100vh;
    display: flex;
    align-items: center;
    padding: var(--space-2xl) var(--canvas-gutter) var(--space-2xl) var(--canvas-pad-x);
  }
```

- [ ] **Step 5: Migrate `.post` canvas references**

Find:
```css
  .post{
    padding: 0 var(--pad-r) 0 var(--pad-x);
  }
```

Replace with:
```css
  .post{
    padding: 0 var(--canvas-gutter) 0 var(--canvas-pad-x);
  }
```

- [ ] **Step 6: Confirm no remaining references to old canvas tokens (outside the mobile media query)**

Run:
```bash
grep -nE 'var\(--(pad-x|pad-r|page-gutter)\)' index.html
```

Expected: only matches inside the `@media (max-width: 900px)` block (the `:root { --page-gutter: 5vw; }` mobile override). Task 6 cleans that up.

If any other matches appear, fix them before committing.

- [ ] **Step 7: Visually verify the wordmark and the canvas split**

```
mcp__Claude_Preview__preview_eval({ serverId, expression: "window.location.hash = '#/'; new Promise(r => setTimeout(r, 400));" })
mcp__Claude_Preview__preview_screenshot({ serverId })
```

Expected:
- Wordmark sits slightly higher in the viewport than before (bottom moved from `4vw` to `5vw`).
- Right gutter unchanged.
- All other routes look identical to their post-Task-4 state. Sanity-check Work and About:
```
mcp__Claude_Preview__preview_eval({ serverId, expression: "window.location.hash = '#/work'; new Promise(r => setTimeout(r, 400));" })
mcp__Claude_Preview__preview_screenshot({ serverId })
mcp__Claude_Preview__preview_eval({ serverId, expression: "window.location.hash = '#/about'; new Promise(r => setTimeout(r, 400));" })
mcp__Claude_Preview__preview_screenshot({ serverId })
```

- [ ] **Step 8: Commit**

```bash
git add index.html
git commit -m "$(cat <<'EOF'
Spacing: rename canvas tokens and equalize wordmark inset

Every site referencing --pad-x / --pad-r / --page-gutter outside
the mobile override now uses --canvas-pad-x / --canvas-gutter
directly. Wordmark bottom moves from 4vw to 5vw (= --canvas-pad-x)
so the left/bottom insets match; retune in a follow-up if the
heavy letterforms need the optical correction back.

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
EOF
)"
```

---

## Task 6: Migrate mobile + delete legacy tokens + final verification

**Goal:** Update the mobile media-query override to use the new token names where they apply, delete the old `--space-1..5` / `--space-v-3..4` / `--pad-x` / `--page-gutter` / `--pad-r` declarations from `:root`, then verify every route on desktop *and* mobile.

**Files:**
- Modify: `index.html` — `:root` (lines ~38–86 still hold legacy tokens), `@media (max-width: 900px)` block (lines ~518–546)

- [ ] **Step 1: Migrate mobile `:root` override**

Find:
```css
  @media (max-width: 900px){
    /* Rail moves to the bottom on mobile, so the right gutter
       collapses — content uses the full width. */
    :root{ --page-gutter: 5vw; }
    .ben{ right: auto; }
```

Replace with:
```css
  @media (max-width: 900px){
    /* Rail moves to the bottom on mobile, so the right gutter
       collapses — content uses the full width. */
    :root{ --canvas-gutter: 5vw; }
    .ben{ right: auto; }
```

- [ ] **Step 2: Migrate the mobile `.about, .blog, .socials` padding**

Find:
```css
    .about, .blog, .socials{ padding: 22vh 5vw 18vh; }
```

Replace with:
```css
    .about, .blog, .socials{ padding: var(--space-2xl) var(--canvas-pad-x); }
```

(The mobile-specific `22vh / 18vh` asymmetry is retired; the centered routes now use the same `--space-2xl` top and bottom that the desktop variant uses. This is a deliberate small mobile change documented in the spec under "no mobile rework beyond mapping existing values where they apply".)

- [ ] **Step 3: Migrate the mobile `.post` padding**

Find:
```css
    .post{ padding: 0 5vw; }
```

Replace with:
```css
    .post{ padding: 0 var(--canvas-pad-x); }
```

- [ ] **Step 4: Leave the remaining mobile values as literals**

The following stay as-is — they are typographic corrections or font-size mappings, not part of the spacing scale:

- `.rail{ ... bottom: 1.4vw; ... gap: 1.6em; }`
- `.entry{ padding-bottom: 8vw; }` — mobile-specific tightening of the entry gap; no clean token mapping
- `.entry h2{ margin-bottom: 0.5em; }` — typographic correction
- `.entry .meta{ ... gap: 0.4em; }` — local rhythm

Do not edit these.

- [ ] **Step 5: Delete legacy tokens from `:root`**

Find:
```css
    --pad-x:     5vw;
    /* Page composition: every route's content lives in the left 70vw;
       the right 30vw is intentional whitespace where the rail sits. */
    --page-gutter: 30vw;
    --pad-r:       var(--page-gutter);
```

Replace with: *(nothing — delete the four lines including the comment)*

```css

```

(Use Edit with empty `new_string` is not supported; instead delete by replacing the block with a single blank line, or by replacing with the directly-following declaration. Use the form below.)

Concretely, find:
```css
    --ink-dim:   rgba(10,10,10,0.5);

    --pad-x:     5vw;
    /* Page composition: every route's content lives in the left 70vw;
       the right 30vw is intentional whitespace where the rail sits. */
    --page-gutter: 30vw;
    --pad-r:       var(--page-gutter);

    --bg-gradient:
```

Replace with:
```css
    --ink-dim:   rgba(10,10,10,0.5);

    --bg-gradient:
```

- [ ] **Step 6: Delete the legacy spacing tokens**

Find:
```css
    /* Legacy tokens — removed in Task 6 once nothing references them. */
    --space-1: 0.6vw;
    --space-2: 1.4vw;
    --space-3: 3vw;
    --space-4: 5vw;
    --space-5: 9vw;
    --space-v-3: 12vh;
    --space-v-4: 14vh;
```

Replace with: *(empty — delete the entire block)*

To delete without leaving the surrounding rule malformed, locate the preceding line (`--canvas-gutter: 30vw;  /* right gutter (rail lives here) */`) and the following line (`/* Measures. */` or whatever comes next in `:root`). Do the deletion by replacing:

```css
    --canvas-gutter: 30vw;  /* right gutter (rail lives here) */

    /* Legacy tokens — removed in Task 6 once nothing references them. */
    --space-1: 0.6vw;
    --space-2: 1.4vw;
    --space-3: 3vw;
    --space-4: 5vw;
    --space-5: 9vw;
    --space-v-3: 12vh;
    --space-v-4: 14vh;

    /* Measures. */
```

With:
```css
    --canvas-gutter: 30vw;  /* right gutter (rail lives here) */

    /* Measures. */
```

- [ ] **Step 7: Confirm zero references to legacy tokens remain**

Run:
```bash
grep -nE '\-\-(space-[1-5v]|space-v|pad-x|pad-r|page-gutter)\b' index.html
```

Expected: no output.

If any remain, fix them: either replace with the appropriate new token (`--canvas-*` or `--space-*`) or leave the literal if it's a typographic correction outside the spacing system.

- [ ] **Step 8: Visually verify every route on desktop**

```
mcp__Claude_Preview__preview_resize({ serverId, preset: "desktop" })
```

For each of `#/`, `#/work`, `#/about`, `#/blog`, `#/socials`, `#/post/dns-resolver-weekend`:
```
mcp__Claude_Preview__preview_eval({ serverId, expression: "window.location.hash = '<route>'; new Promise(r => setTimeout(r, 400));" })
mcp__Claude_Preview__preview_screenshot({ serverId })
```

Expected: every route renders. Check the console:
```
mcp__Claude_Preview__preview_console_logs({ serverId, level: "error" })
```

Expected: no errors.

- [ ] **Step 9: Visually verify mobile**

```
mcp__Claude_Preview__preview_resize({ serverId, preset: "mobile" })
```

Repeat the per-route screenshot pass at mobile width.

Expected:
- All routes render.
- Rail sits at the bottom-center, doesn't overlap critical content (some bleed into the bottom fade is normal).
- About/Blog/Socials block padding is slightly larger top/bottom than before (the old `22vh / 18vh` asymmetry retired). If content overflows in a way that feels wrong, raise it as a follow-up — do not fix in this pass.

- [ ] **Step 10: Final commit**

```bash
git add index.html
git commit -m "$(cat <<'EOF'
Spacing: retire legacy tokens, unify mobile padding

Removes --space-1..5, --space-v-3, --space-v-4, --pad-x,
--page-gutter, --pad-r from :root. Mobile :root override now
targets --canvas-gutter; mobile centered-route padding collapses
to the same --space-2xl used on desktop. Nothing in the file
references the old tokens any longer.

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
EOF
)"
```

---

## Post-flight

- [ ] **Compare against the audit screenshots**

The pass is done. Open each route at desktop and mobile, set them next to the original audit screenshots (taken at the top of this work), and check for:

- Wordmark height (slight upward shift on home — expected).
- Section-label / entry rhythm on Work (slight tightening on large viewports — expected).
- Post body rhythm: paragraph → h2 → paragraph gaps feel even.
- No layout breakage at any breakpoint.

- [ ] **If anything looks wrong:** open a follow-up task to retune the specific token use (NOT the token scale). Document why in the commit.

- [ ] **If everything looks right:** the implementation is complete. The spec and plan stay in `docs/superpowers/` as a record of why the spacing system is what it is.
