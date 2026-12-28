import type { Metadata } from "next";

import { DataProductDetail } from "@/components/data-products/data-product-detail";
import { isLocale } from "@/lib/locale-detection";
import { seoDataProduct } from "@/lib/seo-entity";
import { entityMetadata } from "@/lib/seo-metadata";

/**
 * A product's title is its name and its description what its owner wrote. The
 * canonical address uses the slug, whichever way the page was opened: without
 * one of its own, every product would claim to be the list above it.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; namespaceSlug: string; id: string }>;
}): Promise<Metadata> {
  const { locale, namespaceSlug, id } = await params;
  if (!isLocale(locale)) return {};
  const product = await seoDataProduct(namespaceSlug, id);
  return entityMetadata(
    locale,
    "seo.dataProductDetail",
    product?.name ?? null,
    { namespaceSlug, path: `/data-products/${product?.slug ?? id}` },
    product?.summary,
  );
}

export default async function DataProductDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <DataProductDetail id={id} />;
}
