import type { Metadata } from "next";

import { NamespaceProvider } from "@/components/namespace-provider";
import { workspaceMetadata } from "@/lib/seo-metadata";

/** Reaches the pages below that have no metadata of their own. */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ namespaceSlug: string }>;
}): Promise<Metadata> {
  return workspaceMetadata((await params).namespaceSlug);
}

/**
 * Wraps the whole dashboard subtree in the namespace context, making the
 * `[namespaceSlug]` route segment the active tenant for all API calls.
 */
export default async function NamespaceLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ namespaceSlug: string }>;
}) {
  const { namespaceSlug } = await params;
  return <NamespaceProvider slug={namespaceSlug}>{children}</NamespaceProvider>;
}
