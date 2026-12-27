import path from "node:path";
import type { LoadContext, Plugin } from "@docusaurus/types";

/**
 * Every language is a build of its own, but the content files import the texts
 * of all of them. This leaves only the ones of the language being built, so
 * nobody downloads five languages they do not read.
 */
export default function oneLanguagePlugin(context: LoadContext): Plugin {
  const { currentLocale, defaultLocale, locales } = context.i18n;
  // English is the source the others are laid over: it always stays.
  const others = locales.filter(
    (locale) => locale !== currentLocale && locale !== defaultLocale,
  );
  return {
    name: "classifyre-one-language-plugin",
    configureWebpack(_config, _isServer, { currentBundler }) {
      if (others.length === 0) return {};
      const foreign = new RegExp(
        `(?:/texts/(?:${others.join("|")})/[\\w-]+|\\./(?:${others.join("|")}))\\.json$`,
      );
      return {
        plugins: [
          new currentBundler.instance.NormalModuleReplacementPlugin(
            foreign,
            path.join(context.siteDir, "src/content/texts/empty.json"),
          ),
        ],
      };
    },
  };
}
