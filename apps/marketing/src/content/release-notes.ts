import { localized } from "./localized";
import de from "./texts/de/release-notes.json";
import es from "./texts/es/release-notes.json";
import it from "./texts/it/release-notes.json";
import fr from "./texts/fr/release-notes.json";
import sv from "./texts/sv/release-notes.json";
import pl from "./texts/pl/release-notes.json";

/** The words around the changelog. `languageNote` is not shown in English. */
export const en = {
  eyebrow: "Changelog",
  titleLead: "Release",
  titleMark: "notes",
  lede: "Every user-facing change in every Classifyre release, newest first.",
  intro:
    "These notes are compiled from the changelog in the Classifyre repository when a release is cut, so what you read here is what shipped.",
  latest: "Latest release",
  languageNote:
    "The entries themselves are shown in English, as they are written in the repository.",
  githubReleases: "All releases on GitHub",
  types: {
    Added: "Added",
    Changed: "Changed",
    Deprecated: "Deprecated",
    Removed: "Removed",
    Fixed: "Fixed",
    Security: "Security",
  },
};

export const getReleaseNotes = localized(en, { de, es, it, fr, sv, pl });
