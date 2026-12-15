import type * as React from "react";

/**
 * Safe pass-through stub for `@docusaurus/plugin-content-docs/client` in `apps/marketing`
 * (where `docs: false`). Prevents runtime errors and Rspack missing-export warnings from
 * `@docusaurus/theme-classic` and `@easyops-cn/docusaurus-search-local`.
 */
export function DocsPreferredVersionContextProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}

export function useActivePlugin() {
  return undefined;
}
export function useActiveVersion() {
  return undefined;
}
export function useAllDocsData() {
  return {};
}
export function useDocsPreferredVersion() {
  return { preferredVersion: null, savePreferredVersionName: () => {} };
}
export function useDocsVersionCandidates() {
  return [];
}
export function useActiveDocContext() {
  return {
    activeVersion: undefined,
    activeDoc: undefined,
    alternateDocVersions: {},
  };
}
export function useLayoutDoc() {
  return undefined;
}
export function useLayoutDocsSidebar() {
  return undefined;
}
export function useVersions() {
  return [];
}
export function useLatestVersion() {
  return undefined;
}
