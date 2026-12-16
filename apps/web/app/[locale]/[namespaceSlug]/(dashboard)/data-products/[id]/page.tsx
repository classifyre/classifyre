import { DataProductDetail } from "@/components/data-products/data-product-detail";

export default async function DataProductDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <DataProductDetail id={id} />;
}
