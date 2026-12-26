import { createTin } from "@site/src/components/poster/tin-scene";
import { getHome } from "@site/src/content/home";
import { getLandingCopy } from "@site/src/content/landing";
import { siteLocale } from "@site/src/lib/locale";
import { tinSides } from "@site/src/lib/tables";

/** Shows one tin. `render.ts` opens this page and takes the picture. */

const query = new URLSearchParams(location.search);
const locale = siteLocale(query.get("locale") ?? undefined);
/** The opening shows a tin of any table, turned to who answers for it. */
const owner = query.has("owner");

const LABEL: Record<string, string> = {
  en: "Data product",
  de: "Datenprodukt",
  es: "Producto de datos",
  it: "Data product",
  fr: "Produit de données",
  sv: "Dataprodukt",
  pl: "Produkt danych",
};

const tin = await createTin(
  document.querySelector("canvas")!,
  {
    name: owner
      ? (LABEL[query.get("locale") ?? "en"] ?? LABEL.en!)
      : (getHome(locale).chain.tables[0]?.name ?? ""),
    seal: getLandingCopy(locale).tin.seal,
    sides: tinSides(locale, 0),
  },
  { still: true, onSide: () => {} },
);
tin.show(owner ? 1 : 0);
document.body.dataset.ready = "";
