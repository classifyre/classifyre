import type { LoadContext, Plugin } from "@docusaurus/types";
// CommonJS, without type declarations.
import markdownSourcePlugin from "docusaurus-markdown-source-plugin";

const markdownSource = markdownSourcePlugin as {
  (context: LoadContext, options: unknown): Plugin;
  validateOptions?: (data: { options: unknown; validate: unknown }) => unknown;
};

/**
 * docusaurus-markdown-source-plugin for its "Copy page / Open in …" menu only.
 * Its postBuild writes `<page>/index.md` from the MDX source with the
 * components stripped, which leaves component pages (home, sources, detector
 * references) empty, and it races the llms-txt plugin for `/index.md`.
 * scripts/finish-build.ts writes those files from the built pages instead and
 * adds the `<link rel="alternate" type="text/markdown">`.
 */
export default function markdownSourceMenu(
  context: LoadContext,
  options: unknown,
): Plugin {
  const plugin = markdownSource(context, options);
  delete plugin.postBuild;
  return plugin;
}

export const validateOptions = markdownSource.validateOptions;
