import { en as blogPages } from "./blog-pages";
import { en as covers } from "./covers";
import { en as dataProducts } from "./data-products";
import { en as demos } from "./demos";
import { en as gantry } from "./gantry";
import { en as get } from "./get";
import { en as home } from "./home";
import { en as imprint } from "./imprint";
import { en as landing } from "./landing";
import { en as pillars } from "./pillars";
import { en as posters } from "./posters";
import { en as releaseNotes } from "./release-notes";
import { en as security } from "./security";
import { en as semanticLayer } from "./semantic-layer";
import { en as site } from "./site";
import { en as sources } from "./sources";
import { en as support } from "./support";
import { english as topics } from "./topics";
import { en as webhooks } from "./webhooks";
import { textsOf, type TextTree } from "./localized";

/**
 * Every content file with words in it, in the order a translator should read
 * them. `packages/i18n` takes the English from here; each area has its texts
 * in `texts/<lang>/<area>.json`.
 */
const AREAS = {
  site,
  home,
  landing,
  posters,
  "data-products": dataProducts,
  "semantic-layer": semanticLayer,
  webhooks,
  get,
  sources,
  support,
  security,
  topics,
  gantry,
  demos,
  pillars,
  "blog-pages": blogPages,
  "release-notes": releaseNotes,
  imprint,
  covers,
};

export function englishTexts(): Record<string, TextTree> {
  return Object.fromEntries(
    Object.entries(AREAS).map(([area, copy]) => [area, textsOf(copy)]),
  );
}
