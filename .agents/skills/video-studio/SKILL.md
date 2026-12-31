---
name: video-studio
description: Use when planning, creating, editing, previewing, or rendering a Classifyre video in apps/studio (Remotion), or preparing its voiceover, subtitles, and YouTube metadata.
---

# Video Studio

`apps/studio` is a Remotion workspace inside the monorepo for creating Classifyre videos with real UI components, theme variables, logo, and mascot (Mr. Fyre). Read `apps/studio/README.md` for technical commands and optional `src/kit/` helpers. `apps/studio/MOTION_GRAPHICS.md` explains how our motion graphics work (libraries, realistic 3D, timing, traps) and lists the visual worlds that earlier films already used: it is a reference, not a template. Add a line there when a film is finished.

## Creative Freedom & Minimal Rules

Every video should have its **own fresh visual concept, structure, rhythm, and style**—never repeat a fixed template or copy layouts from old folders in `apps/studio/videos/`. Components in `apps/studio/src/kit/` (laptops, browsers, paper desk, headline cards, etc.) are optional building blocks, not a mandatory look.

Only four rules are fixed:

1. **Mascot (Mr. Fyre) with clean positioning:** Mr. Fyre is the speaking presenter (`mascot/poses/*.png` via `MascotNarrator`, `Fyre2D`, or `Fyre2DActor`, or `Mascot` from `src/kit`). Position him cleanly so he never clips awkwardly or covers important visuals, and never horizontally mirror `think` (its drawn `?` flips backwards). **How** he talks, poses, animates, enters, or interacts with scenes is completely free and creative.
2. **Main brand green from CSS variable:** Always use Classifyre's main green via its theme CSS variable (`var(--accent)` / `var(--color-accent)` / Tailwind `bg-accent` / `text-accent`, and `var(--accent-ink)` on light backgrounds). Never hardcode a different green.
3. **Voice consistency:** Keep the TTS voice setup: model `google/gemini-3.8-flash-tts`, voice `Charon`, `maxPause: 0.34` via `apps/studio/tools/voice.ts` (clips normalized to `-18 LUFS`, final export to `-14 LUFS`).
4. **YouTube technical deliverables:** Every finished video includes a `youtube.md` file with **title**, **description** (with chapters), **tags**, and **transcript**, plus `.srt` subtitle files from `apps/studio/tools/subtitles.ts`. Do not burn `<Captions>` into the video frames unless asked.

## Workflow

### 1. Scenario, Spoken Text & Asset Plan (Always First — Stop Before Building)

Regardless of what the user asks, **never jump straight into coding or voice generation.** Always start by producing a clear, human-readable plan for review:

1. **Gather what you will show:** Verify real product facts, docs, code, or UI if showing Classifyre features. Collect the concrete assets you plan to use (real UI components/captures, mascot poses, stock imagery via `apps/studio/IMAGE_SEARCH.md`, audio/music).
2. **Proactively ask for custom generated visuals:** The user can supply or generate custom images or video clips in **any style** (cartoonish, hand-drawn, illustration, motion graphics, 3D animation, comic, hyper-realistic, etc.). Be creative—whenever a scene would look much better with custom media, ask the user for it with a concrete visual description/prompt, style, and aspect ratio.
3. **Present an easy-to-read review doc** containing:
   - **Creative direction:** Brief visual concept and what makes this video look distinct.
   - **Scenario & spoken text:** Scene-by-scene visual beats paired with the exact narration text, written cleanly so a human can read and edit it effortlessly.
   - **Assets plan:** What you already gathered or will capture vs. custom images/videos you are asking the user to generate or provide.
4. **Wait for approval:** Go back and forth until the user approves. If the user replies with specific tweaks and tells you to apply them and start building right away, apply those tweaks and proceed immediately to Step 2.

### 2. Technical Production (Video, Audio & YouTube Package)

Once approved:

1. **Save the scenario** to `apps/studio/videos/<name>/scenario.md`. (`videos/` and `out/` are gitignored—never `git add -f` them.)
2. **Tokens:** `OPEN_ROUTER_KEY` (and optional `PEXELS_API_KEY`, `TUMBLR_KEY`, `TUMBLR_SECRET`) live in `apps/studio/.env` (or per-video `apps/studio/videos/<name>/.env`). `tools/voice.ts` and `tools/hear.ts` read them automatically.
3. **Generate & verify voiceover:**
   - Write `apps/studio/videos/<name>/script.ts` exporting `SCRIPT`, `VOICE` (`model: "google/gemini-3.8-flash-tts"`, `voice: "Charon"`, `maxPause: 0.34`), and optional `SUBTITLES`.
   - Run:
     ```bash
     bun apps/studio/tools/voice.ts <name>            # --only <id> for trial, --recut to adjust maxPause
     bun apps/studio/tools/hear.ts <name>             # verify spoken words against script
     bun apps/studio/tools/stops.ts <name> --write    # fit sentence pause indices
     ```
   - Optional music bed: `sh apps/studio/tools/loop.sh <name> <piece> <seconds>` (or `tools/bed.sh`).
4. **Build the composition (`apps/studio/videos/<name>/video.tsx`):**
   - Default-export `defineVideo({ id, component, durationInFrames })`. Split scenes into `scenes/*.tsx` when helpful.
   - Use `remotion-best-practices` and sibling `remotion-*` skills for Remotion APIs, transitions, media embedding, and audio. Run studio commands with `bun run studio` / `bun run --cwd apps/studio ...` (not `npx remotion`).
   - **Technical rendering rules:**
     - Wrap every scene in `Stage` (supplies theme, fonts, and `--accent`).
     - Drive all motion from the Remotion frame (`useCurrentFrame`, `interpolate`, `spring`, etc.). Never rely on CSS transitions, `animate-*` classes, or `:hover`.
     - Keep all data deterministic (no `Date.now()` or `Math.random()`).
     - Render Radix overlays inline or pass a `container` inside `Stage` so portals do not lose theme/fonts.
     - When showing `@workspace/ui` or borrowed `apps/web` (`src/borrow/web.ts`) components, wrap them in `Viewport` so they scale legibly.
   - Inspect key stills before exporting:
     ```bash
     bun run --cwd apps/studio still <Id> out/check-<n>.png --frame=<n>
     ```
5. **Create YouTube deliverables:**
   - Export subtitles: `bun apps/studio/tools/subtitles.ts <name> <Id>` → `apps/studio/out/<Id>.en.srt` (+ any translations).
   - Write `apps/studio/videos/<name>/youtube.md` with **Title**, **Description** (including chapters/timestamps), **Tags**, and **Transcript**.

### 3. Fast Low-Res Review Export (720p)

Export a fast 720p preview first so the user can watch and verify timing, visuals, and audio without waiting on 4K:

```bash
sh apps/studio/tools/youtube.sh <Id> 720p
```

Share `apps/studio/out/<Id>-720p.mp4` (and `youtube.md` / `.srt` paths) with the user. **Do not render 4K until the user approves.**

### 4. Final 4K Export (After User Confirmation)

Once the user confirms the 720p review is good and gives the go-ahead for 4K:

```bash
sh apps/studio/tools/youtube.sh <Id> 4k
```

→ `apps/studio/out/<Id>-4k.mp4`

## Technical Hygiene & Licence

- If a render is aborted manually, clean up stray browser processes: `pkill -9 -f chrome-headless-shell`.
- After editing anything in `apps/studio/src/`, run `bun run --cwd apps/studio lint` and `bun run --cwd apps/studio check-types`.
- Use free Remotion core packages only (`remotion`, `@remotion/cli`, `@remotion/transitions`, `@remotion/google-fonts`, `@remotion/tailwind-v4`, `@remotion/eslint-plugin`). Keep every `remotion` and `@remotion/*` version identical and exact (no `^`). Do not add Editor Starter, Lambda, or other paid Remotion products.
