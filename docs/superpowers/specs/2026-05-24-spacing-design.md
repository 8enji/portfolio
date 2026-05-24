# Spacing System — Design Pass

**Date:** 2026-05-24
**Scope:** `index.html` (style block only). No content or router changes.

## Problem

Spacing today is two unrelated vocabularies stacked on each other:

- A horizontal `vw` ramp (`--space-1`..`--space-5`, values `0.6 / 1.4 / 3 / 5 / 9` vw).
- A vertical `vh` token set (`--space-v-3`: 12vh, `--space-v-4`: 14vh) with no small-end equivalent — local rhythm uses one-off `em` and `vh` literals (`0.6em`, `1.6em`, `0.55em`, `2.4em`, `5vh`, `0.07em`, `1.4em`...).
- `top-spacer` / `bottom-spacer` are a third pattern using `clamp(px, vh, px)`.
- `--space-4` (5vw) duplicates `--pad-x` (5vw) under a different name.

Same relationships across the page are expressed in different units with no shared ratio. The result is a system where any given gap is defensible in isolation but the set isn't legible as a whole.

## Goal

One spacing scale, `rem`-based and anchored to body type (`html { font-size: 18px }` so `1rem = 18px = 1em on body`), used everywhere. Layout composition (page padding, right gutter) kept separate and named, expressed in `vw` because its job is dividing canvas, not aligning to text rhythm.

`rem` rather than `em` so values are consistent regardless of which element the token is used on. Element-local `em` would make `.section-label` (font 12px) treat `8em` as 96px while the post body treats it as 168px — the same token meaning different gaps depending on context. `rem` anchors the scale to one number.

## The system

### Spacing scale — six tokens, doubling

```css
/* Anchor: html { font-size: 18px } so 1rem = body type. */
--space-xs:   0.5rem;   /*   9px — hairline, inline gaps */
--space-sm:   1rem;     /*  18px — component-internal */
--space-md:   2rem;     /*  36px — heading → body, sibling gaps */
--space-lg:   4rem;     /*  72px — between sections within a route */
--space-xl:   8rem;     /* 144px — major region breaks */
--space-2xl:  12rem;    /* 216px — page edges, scroll-route inset */
```

Same ramp horizontally and vertically. Every gap reads as a multiple of body type. Each step is 2× the last; neighbors are subtly different, any-other-step is decisively different.

### Canvas composition — two tokens, viewport-bound

```css
--canvas-pad-x:   5vw;    /* left content edge */
--canvas-gutter:  30vw;   /* right gutter (rail lives here) */
```

These exist because the 70/30 page split is a composition rule about dividing canvas, not a rhythm rule about text. Keeping them named and separate makes the intent explicit instead of hiding inside the spacing scale. `--pad-r` (which currently aliases `--page-gutter`) is replaced by direct use of `--canvas-gutter`.

### Type scale — untouched

Type tokens (`--fs-*`) are already coherent. Out of scope.

## Per-route remapping

Every existing spacing site maps to one of the six tokens. Where today's value sits between two steps, the mapping picks the step closer to today's visible intent.

### Scroll routes (Work, Post)

| Site | Today | New |
|---|---|---|
| `.top-spacer` | `clamp(160px, 22vh, 280px)` | `--space-2xl` |
| `.bottom-spacer` | `clamp(140px, 20vh, 240px)` | `--space-2xl` |
| `.scroll` fade mask | `16vh` top / `12vh` bottom | `--space-2xl` both |

The fade mask length equalling the spacer length is deliberate: content emerges from the fade exactly when the spacer ends.

### Work

| Site | Today | New |
|---|---|---|
| `.section-label` padding-top | `--space-5` (9vw) | `--space-xl` |
| `.section-label` padding-bottom | `--space-2` (1.4vw) | `--space-sm` |
| `.entry + .section-label` padding-top | `--space-4` (5vw) | `--space-lg` |
| `.entry` padding-top | `--space-2` (1.4vw) | `--space-sm` |
| `.entry` padding-bottom | `--space-3` (3vw) | `--space-md` |
| `.entry:last-of-type` padding-bottom | `2vw` | `--space-md` |
| `.entry .meta` margin-bottom | `--space-1` (0.6vw) | `--space-xs` |
| `.entry .meta` inline gap | `1.6em` | `--space-md` |
| `.entry .body` gap | `0.7em` | `--space-sm` |
| `.entry .body .link` margin-top | `0.6em` (≈7px) | `--space-xs` (9px) |

### About / Blog / Socials (centered)

| Site | Today | New |
|---|---|---|
| Block padding-top/bottom | `--space-v-4` (14vh, ≈100–150px) | `--space-lg` (72px) |
| `.blog li` margin-bottom | `0.55em` | `--space-xs` |
| `.socials li a .handle` margin-left | `0.5em` | `--space-xs` |

Centered-route padding uses `--space-lg`, not `--space-2xl`. Scroll routes can absorb the larger spacer because they're scroll containers; centered routes need to leave room for content within `100vh` on common laptop heights (720–800px). The principle is "use the largest token that doesn't push content off the screen on a typical laptop."

### Post

| Site | Today | New |
|---|---|---|
| `h1.title` margin-bottom | `0.4em` (≈39px) | `--space-md` (36px) |
| `.dek` margin-bottom | `5vh` | `--space-md` |
| `.post .body p` margin-bottom | `1em` | `--space-sm` |
| `.post .body h2` margin-top | `2.4em` | `--space-md` |
| `.post .body h2` margin-bottom | `0.8em` | `--space-sm` |
| `.post .body h2` padding-top | `1.2em` | `--space-sm` |
| `.post .body blockquote` margin top/bottom | `1.4em` | `--space-md` |
| `.post .body pre` margin-top | `1em` | `--space-sm` |
| `.post .body pre` margin-bottom | `1.4em` | `--space-md` |
| `.signoff` margin-top | `5vh` | `--space-md` |

## Edge cases

### Wordmark — equalize the bottom

Today: `left: calc(5vw - 0.25em)`, `bottom: calc(4vw - 0.25em)`. The 4-vs-5 asymmetry is undocumented. Equalize both sides to `var(--canvas-pad-x)`. If the resulting optical balance is wrong (heavy-bottom letterforms can read heavier when the literal margin matches the sides), retune in implementation — but with a comment, not a magic number.

### Typographic margin corrections — kept

`.entry h2`, `.about h1`, `.blog h1`, `.socials h1` use `margin: -0.25em -0.25em 0.07em -0.25em`. The negative margins are the inverse of the heading's own `padding: 0.25em` (which exists so the mask textures don't clip glyph edges). The `0.07em` bottom margin is the tiny correction that cancels descender overlap from the tightened 0.84 line-height. These are not spacing decisions — they are typographic glue. They stay.

`h1.title` (post) uses similar `margin: -0.25em -0.25em 0.4em -0.25em`. The negative sides stay; the bottom changes from `0.4em` → `--space-md` (36px, ≈ today's 39px).

### Mobile rail — observed, not changed

The mobile rail sits at `bottom: 1.4vw` and the scroll routes' bottom-spacer becomes `--space-2xl` (≈ 216px at 18px root), so content clears the rail. No change required for this pass.

## What stays out of scope

- Type scale (`--fs-*`).
- Letter-spacing tokens (`--ls-*`).
- Link recipe, underline offset, motion timings.
- Background gradient, grain, mask textures, fonts.
- Router, content data (`content.js`), tweak panel.
- The mobile rail's positioning model.

## Visible result, expected

Most gaps move within ~10–20% of where they are today. The visible shifts are:

- Top/bottom of scroll routes feel consistent across Work and Post (same value via `--space-2xl`).
- The dek-to-body gap on Post and the centered-route padding now share the same token as the scroll-route inset (every route uses one value for "distance from canvas edge").
- Section labels on Work get slightly tighter (9vw → 8em) at large viewports, slightly looser at small viewports.
- Wordmark moves from `bottom: 4vw` to `5vw` — a small upward shift that we'll evaluate in screenshots.

If any specific shift reads worse, retune the individual token use (not the token set) and document why.

## Non-goals

- No new features.
- No restructuring of routes, components, or the data model.
- No backwards-compatibility aliases for the old tokens — old names are renamed/removed in one pass.
- No mobile rework beyond mapping existing mobile media-query values onto the new tokens where they apply.
