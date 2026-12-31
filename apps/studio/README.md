# Studio

Video production studio for Classifyre, built on [Remotion](https://www.remotion.dev).

It lives inside the monorepo so product videos can import Classifyre's real UI components, theme, CSS variables, fonts, logo, and mascot (Mr. Fyre) instead of redrawing them.

How our motion graphics work (libraries, the realistic steel, timing, traps) is explained in [MOTION_GRAPHICS.md](MOTION_GRAPHICS.md).

It is not part of the shipped product. The root `Dockerfile` filters it out (`--filter '!@classifyre/studio'`), so Remotion never enters production images.

## Commands

Run these from the repo root:

```bash
bun run studio                       # open the interactive Remotion preview
bun run studio:render <id>           # render to apps/studio/out/<id>.mp4
bun run --cwd apps/studio still <id> out/frame.png --frame=90
```

`ReuseCheck` is the built-in smoke-test composition made of `@workspace/ui` components. If it renders cleanly, UI reuse works.

For narrated videos, use the scripts in `apps/studio/tools/` (run from the repo root):

```bash
bun apps/studio/tools/voice.ts <video-folder>                  # generate TTS clips from script.ts
bun apps/studio/tools/hear.ts <video-folder>                   # verify spoken words against script.ts
bun apps/studio/tools/stops.ts <video-folder> [--write]        # fit sentence pause indices
sh apps/studio/tools/bed.sh <video-folder>                     # generate a stand-in music bed
sh apps/studio/tools/loop.sh <video-folder> <piece> <sec>      # loop a music track to video length
bun apps/studio/tools/subtitles.ts <video-folder> <id>         # export out/<id>.en.srt + translations
sh apps/studio/tools/youtube.sh <id> [720p|1080p|4k|both]      # export out/<id>-<size>.mp4
```

API tokens (`OPEN_ROUTER_KEY`, plus optional `PEXELS_API_KEY`, `TUMBLR_KEY`, `TUMBLR_SECRET` for `IMAGE_SEARCH.md`) live in `apps/studio/.env` (or per-video `apps/studio/videos/<name>/.env`). `tools/voice.ts` and `tools/hear.ts` check the video's `.env` first and fall back to `apps/studio/.env`.

The first render downloads Chrome Headless Shell (~95 MB) into `node_modules`.

## Folder layout

| Path | Committed | Purpose |
| --- | --- | --- |
| `src/kit/` | yes | Optional shared video components and helpers (listed below) |
| `src/borrow/` | yes | Helpers to import prop-driven components from `apps/web` (`src/borrow/README.md`) |
| `src/smoke/` | yes | `ReuseCheck` smoke composition |
| `tools/` | yes | Voice generation/checking, music looping, subtitles, YouTube export |
| `IMAGE_SEARCH.md` | yes | Optional curl snippets for searching stock imagery (Pexels, Tumblr, Cosmos) |
| `videos/` | no | Local video folders (`scenario.md`, scripts, scenes, audio, captures) |
| `out/` | no | Rendered MP4s, stills, and subtitle files |

## Optional shared kit (`src/kit/`)

Everything in `src/kit/` is optional — use what fits a video and build custom scenes freely. `import { … } from "../../src/kit"` provides:

| Exports | Purpose |
| --- | --- |
| `Stage`, `Viewport` | Theme, fonts, CSS variables (`--accent`, `--accent-ink`), and browser-scale framing |
| `Rise`, `Pop`, `useEnter`, `useCount` | Frame-driven entrance animations and counters |
| `glide`, `arrive`, `during`, `track`, `typed` | Frame-driven motion, scrolling, and typing helpers |
| `Desktop`, `Window`, `Browser`, `Cursor`, `Camera` | Optional laptop/browser shell, pointer animation, and camera zoom/pan |
| `useSpots`, `route`, `useOffsets`, `fill`, `useHands` | Measuring targets, routing cursor paths, and typing into inputs |
| `cut`, `captionParts`, `subtitles` | Converting scripts and audio durations into frame timings (`at`, `sentence`, `phrase`, `end`) |
| `Voice`, `Captions`, `Bed`, `MascotNarrator`, `Narrator` | Audio playback, captions, background music, and Mr. Fyre cue-sheet narrators |
| `Chip`, `Headline`, `Mark` | Optional typography callout components |
| `Logo`, `Mascot`, `Fyre2D`, `Fyre2DActor`, `MrFyre`, `MrFyreActor` | Brand assets, 2D Procreate mascot (default), and legacy Blender presenter |

Three optional modules are imported by their direct path:

- `src/kit/app-shell`: `AppShell`, `T()` for English UI strings, and browser window constants (`BROWSER`, `ZOOM`, `PAGE`).
- `src/kit/paper`: paper-table graphic helpers (`Desk`, `Sheet`, `Cutout`, `Print`, `Stamp`, `Tag`, `Panel`, `Marker`, `Marked`, `Thread`, `Pin`, `Stroke`, `Greeking`).
- `src/kit/case-board`: `FilmBoard` (wrapper around `@workspace/case-board` with controlled camera).

Render toggles: pass `--props='{"captions":false}'` to hide burnt-in captions, or `--props='{"fyre":false}'` to hide Mr. Fyre.

## Creating a video

Create `videos/<name>/video.tsx`. `src/Root.tsx` discovers it automatically. Save the approved brief beside it as `videos/<name>/scenario.md`.

```tsx
import { StatsCard } from "@workspace/ui/components/stats-card";
import { defineVideo, Rise, Stage, Viewport } from "../../src/kit";

function GovernanceDemo() {
  return (
    <Stage theme="dark" grid>
      <Viewport scale={2} className="p-10">
        <Rise delay={10}>
          <StatsCard title="Governed assets" value="42" />
        </Rise>
      </Viewport>
    </Stage>
  );
}

export default defineVideo({
  id: "GovernanceDemo", // also the output filename
  component: GovernanceDemo,
  durationInFrames: 150, // 30 fps, 1920x1080 by default
});
```

## Rendering rules

- **Wrap every scene in `Stage`.** It provides the theme class, fonts, and CSS variables (including `--accent` / `bg-accent` / `text-accent` and `--accent-ink`). Radix overlays (dialog, popover, tooltip) portal to `document.body` outside `Stage` — pass a `container` inside `Stage` or render them inline.
- **When showing product UI, prefer real UI.** Import from `@workspace/ui/components/*`, borrow prop-driven components through `src/borrow/`, or capture live app screens with Playwright. Wrap product UI in `Viewport` so browser-sized components scale cleanly at 1080p.
- **Animate from the frame.** Use `Rise`, `Pop`, `useEnter`, `useCount`, or Remotion's `interpolate`/`spring`. CSS transitions, `animate-*`, and `:hover` states do not render reliably.
- **Keep data deterministic.** Never use `Date.now()` or `Math.random()`. Use fixed dates and Remotion's `random()`.

## Mr. Fyre (2D Procreate mascot)

Hand-drawn 2D Procreate poses live in `mascot/poses/*.png` (25 aligned `1200×1200` transparent PNGs with opaque white fill and a subtle 4 px white paper edge — works on dark and light backgrounds with **zero Blender dependency**):

```tsx
<Fyre2D pose="point" height={540} flip />
```

For animated cue sheets, use `MascotNarrator` (or `Fyre2DActor` directly):

```tsx
<MascotNarrator
  cues={[
    { at: 0, pose: "wave", x: 1420, y: 965, height: 700 },
    { at: 60, pose: "explain", x: 260, y: 1010, height: 520 },
    { at: 180, pose: "point", x: 260, y: 1010, height: 520 },
    { at: 260, pose: "walk", x: 960, y: 1010, height: 520 },
  ]}
/>
```

Each cue only lists properties that change. `Fyre2DActor` supports smooth gliding, a subtle 2D `spring` squash-and-stretch pop on pose switches (`bounce={false}` disables it), and an automatic 3-frame stride loop for `pose: "walk"`. Directional poses face screen right; pass `flip` to mirror him, **except `think`** (which has a drawn `?` above his hat and is never flipped so `?` stays readable).

Available poses (`mascot/poses/*.png`): `pockets`, `explain`, `point`, `present`, `think`, `aha`, `wave`, `spread`, `crossed`, `stop`, `check`, `shrug`, `point-up`, `lean-in`, `compare`, `peek`, `guard`, `walk-1`, `walk-2`, `walk-3` (or animated `"walk"`), `run`, `surprised`, `tirol-tip`, `tirol-coffee`, `tirol-hike`.

*(Legacy 3D Blender `MrFyre`, `MrFyreActor`, and `Narrator` remain available in `src/kit` for older videos; see `blender/README.md` if you ever need to re-render 3D sprites.)*

## Fonts

`src/kit/fonts.ts` loads the same four font families as `apps/web/app/[locale]/layout.tsx` (without `next/font`). Keep both lists in sync when changing fonts.

## Licence

Remotion is source-available, not OSI open source. It is free for individuals and companies up to three people (including commercial use); larger companies require a Remotion company licence (<https://www.remotion.dev/docs/license>). This workspace uses free core packages only — no Editor Starter, no Lambda.
