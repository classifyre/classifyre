import { MetricEditorPage } from "@/components/data-products/metrics/metric-editor-page";

export default async function EditMetricPage({
  params,
}: {
  params: Promise<{ id: string; metricId: string }>;
}) {
  const { id, metricId } = await params;
  return (
    <MetricEditorPage productId={id} metricId={decodeURIComponent(metricId)} />
  );
}
