# Borrowing components from `apps/web`

Product videos should show real Classifyre UI. Most shared components live in `packages/ui` (and `packages/case-board` for case views) and can be imported directly.

Some useful components live only inside `apps/web` (for example, source setup cards or action toolbars). This folder lets videos import them in place without copying code.

## How it works

Files inside `apps/web` use their own `@/` path alias and `tsconfig.json`. Here we load them with `require.context` (which the bundler resolves while keeping Studio's TypeScript check clean) and export typed wrappers:

```ts
const cards = require.context(
  "../../../web/components",
  false,
  /sampling-card\.tsx$/,
);
export const { SamplingCard } = cards<{
  SamplingCard: ComponentType<SamplingCardProps>;
}>("./sampling-card.tsx");
```

`remotion.config.ts` scopes the `@/` alias to files inside `apps/web`, and `src/studio.css` tells Tailwind to scan those components so their classes are compiled.

Import borrowed components from `web.ts`:

```ts
import { SamplingCard, StickyActionToolbar } from "../../../src/borrow/web";
```

Add new borrowed components here rather than directly inside a single video folder.

## Stand-in modules

A few app modules depend on Next.js runtime hooks or build-time values that do not exist in Remotion. They are swapped via alias overrides:

| File                 | Replaces                                          | Why                                                                                                                        |
| -------------------- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `web-translation.ts` | `apps/web/hooks/use-translation.ts`               | Reads English strings directly from the web app's dictionary (`webText`) instead of fetching locale settings from the API. |
| `steel-machine.ts`   | `apps/marketing/src/components/poster/machine.ts` | The website runs its steel machines on the clock; the stand-in asks a machine what it looks like at a given frame.         |

## The marketing site's steel

`steel.tsx` draws the three.js factory of classifyre.com inside a scene. `machine()` borrows one of the site's finished machines, `scene()` builds a new one from the same hall (belt, tins, containers, boards), and `<Steel make={…} />` renders either from the current frame. It needs WebGL, which `remotion.config.ts` switches on.

## What can be borrowed (and what cannot)

- **Can be borrowed:** pure prop-driven components that only import React, `@workspace/ui`, the translation hook, and pure helpers from their app's `lib/` (for example `sampling-card.tsx`, `schedule-card.tsx`, `sticky-action-toolbar.tsx`, `stepper-nav.tsx`).
- **Cannot be borrowed directly:** components that call Next.js router hooks or fetch API data themselves (for example `sources-table.tsx`, `app-sidebar.tsx`, or data-fetching pages). For those screens, capture the real running app with Playwright or extract the presentation part into `packages/ui` first.

Remember that CSS animations, transitions, and `setInterval` inside borrowed components do not render properly in Remotion. Disable wall-clock animations in your scene CSS and drive motion from the frame.
