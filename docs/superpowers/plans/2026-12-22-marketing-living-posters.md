# Living Posters, Stage 1 (opening and tin) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the home page's hero and Data Products spotlight with the first two living posters.

**Architecture:** A `poster/` component folder holds the shared kit (buttons, paper mascot, visibility hook). The hero is server-rendered text with CSS 3D slabs. The tin is a three.js scene, loaded on approach, over a pre-rendered still.

**Tech Stack:** React 19, Docusaurus 3.10, Tailwind 4, three.js.

**Spec:** `docs/superpowers/specs/2026-12-22-marketing-living-posters-design.md`

## Global Constraints

- Fonts and colours: the existing tokens only. Accent `#b7ff00`, black, white.
- EN and DE strings live in `content/landing.ts` and `content/landing-de.ts`.
- `prefers-reduced-motion`: no loops, no autoplay, instant state changes.
- Touch targets of 44px or more; no horizontal scroll at 320px.

## Review Focus

- Script disabled or slow: the record is masked and legible, the tin shows its still.
- WebGL missing or the 3D file fails to load: still and texts keep working, no error screen.
- Vertical swipe starting on the tin: the page scrolls.
- Tapping a reader during autoplay: autoplay stops for good.
- Long German strings at 320px: no clipping.

### Task 1: Poster kit

**Files:** Create `src/components/poster/{slab-button,paper-fyre,use-on-screen}.tsx`, `src/css/poster.css`, `scripts/cut-mascot.sh`, `static/marketing/mascot/paper/*.webp`

**Produces:** `SlabButton({ href, tone, children, external })`, `PaperFyre({ pose, alt, className })`, `useOnScreen(ref, margin): boolean`

- [ ] Cut head and body layers from `mascot/poses`, and check the recombined layers against the originals
- [ ] Build the kit, then `bun run check-types`

### Task 2: Opening

**Files:** Create `src/components/poster/record-poster.tsx`; modify `landing/hero.tsx`, both landing copy files

- [ ] Reader states `analyst | finance | agent`; first render is `analyst`
- [ ] Browser check at 1440, 768, 390 and 320px, EN and DE, light and dark, reduced motion, no script

### Task 3: Tin

**Files:** Create `src/components/poster/{tin-section,tin-scene}.ts(x)`, `static/marketing/poster/tin-{en,de}.webp`; modify `landing/index.tsx`, copy files, `package.json`

- [ ] Four sides, each a button; drag spins and snaps to the nearest side
- [ ] Same browser checks, plus WebKit, WebGL off, and vertical swipe

### Task 4: Verify

- [ ] `bun run check-types`, `bun run lint`, `bun run build`; compare the size of the first JavaScript load before and after
