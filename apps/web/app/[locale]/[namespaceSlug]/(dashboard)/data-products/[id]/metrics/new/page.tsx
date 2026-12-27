import { MetricEditorPage } from "@/components/data-products/metrics/metric-editor-page";

export default async function NewMetricPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <MetricEditorPage productId={id} metricId={null} />;
}
