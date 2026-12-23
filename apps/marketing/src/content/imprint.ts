import { localized } from "./localized";
import de from "./texts/de/imprint.json";

/** The legal notice. */
export const en = {
  title: "Legal notice",
  lede: "Who is behind the Classifyre websites. Disclosure pursuant to § 25(5) of the Austrian Media Act (MedienG).",
  rows: [
    ["Media owner", "Michael Bender"],
    [
      "Business purpose",
      "Development and support of open-source software for data governance",
    ],
    ["Country", "Austria"],
  ],
  contact: "Contact",
  license: "Classifyre is licensed under Apache-2.0.",
  privacy: "Privacy policy",
};

export const getImprint = localized(en, { de });
