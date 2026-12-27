import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { BoxGeometry } from "three";

import {
  FLOOR,
  LETTERS,
  openFactory,
} from "@site/src/components/poster/factory";
import { BrandMark } from "@site/src/components/poster/brand-mark";
import { logoOf } from "@site/src/components/poster/logo-image";
import type { Hall } from "@site/src/components/poster/machine";

import { en, getCovers } from "@site/src/content/covers";
import { siteLocale } from "@site/src/lib/locale";
import { COVERS, type Cover } from "./scenes";

/** Shows one cover. `render.ts` opens this page and takes the pictures. */

const query = new URLSearchParams(location.search);
const cover = COVERS.find((c) => c.slug === query.get("slug")) ?? COVERS[0]!;
const locale = siteLocale(query.get("locale") ?? undefined);

/** Hundredths of the width; undefined leaves it to the style sheet. */
function titleSize({ size, slug }: Cover): number | undefined {
  if (typeof size !== "object") return size;
  const longest = (lines: readonly string[]) =>
    Math.max(...lines.map((line) => line.length));
  const share =
    longest(en[slug].title) / longest(getCovers(locale)[slug].title);
  return size[locale] ?? size.en * Math.min(1, share);
}

async function show() {
  document.body.dataset.tone = cover.tone;
  const title = document.querySelector("h1")!;
  const size = titleSize(cover);
  if (size) title.style.fontSize = `${size}vw`;
  for (const line of getCovers(locale)[cover.slug].title) {
    const span = document.createElement("span");
    span.textContent = line;
    title.append(span);
  }
  const hidden = document.querySelector("#logos")!;
  const ids = cover.logos ?? [];
  flushSync(() =>
    createRoot(hidden).render(
      ids.map((id) => (
        <i key={id}>
          <BrandMark id={id} />
        </i>
      )),
    ),
  );
  // On the black plates of the assistants the marks are white.
  const ink = ids.includes("claude") ? "#ffffff" : "#0a0a0a";
  const drawn = await Promise.all(
    Array.from(hidden.children).map((holder) => logoOf(holder, ink)),
  );
  await Promise.all([
    document.fonts.load('100px "League Gothic"', LETTERS),
    document.fonts.load('600 40px "IBM Plex Sans"', LETTERS),
  ]);
  const canvas = document.querySelector("canvas")!;
  const hall: Hall = await openFactory(canvas);
  hall.put(new BoxGeometry(80, 0.6, 5), hall.rubber, 0, FLOOR - 0.3, 0);
  const paint = cover.build(hall, {
    locale,
    tone: cover.tone,
    logo: (id) => drawn[ids.indexOf(id)]!,
  });
  let p = Number(query.get("p") ?? cover.still);
  hall.aim(-2.25, FLOOR - 0.52, 7.2);
  hall.open(
    () => paint(p),
    () => false,
  );
  Object.assign(window, {
    cover: { seconds: cover.seconds, still: cover.still },
    at(next: number) {
      p = next;
      hall.draw();
    },
  });
}

void show();
