import { SourceScanPage } from "@/components/scans/scan-pages";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string; scanId: string }>;
}) {
  const { id, scanId } = await params;
  return <SourceScanPage key={id} sourceId={id} scanId={scanId} />;
}
