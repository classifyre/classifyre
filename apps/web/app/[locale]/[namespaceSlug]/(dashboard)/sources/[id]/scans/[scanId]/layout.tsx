import type { Metadata } from "next";

import { isLocale } from "@/lib/locale-detection";
import { entityMetadata } from "@/lib/seo-metadata";
import { seoEntityName } from "@/lib/seo-entity";

export async function generateMetadata({
  params,
}: {
  params: Promise<{
    locale: string;
    namespaceSlug: string;
    id: string;
    scanId: string;
  }>;
}): Promise<Metadata> {
  const { locale, namespaceSlug, id, scanId } = await params;
  if (!isLocale(locale)) return {};
  const name = await seoEntityName("scan", namespaceSlug, scanId);
  return entityMetadata(locale, "seo.scanDetail", name, {
    namespaceSlug,
    path: `/sources/${id}/scans/${scanId}`,
  });
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
