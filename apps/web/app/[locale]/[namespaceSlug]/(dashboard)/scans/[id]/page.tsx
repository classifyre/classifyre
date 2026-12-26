import { Suspense } from "react";
import { ScanRedirect } from "@/components/scans/scan-pages";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <Suspense>
      <ScanRedirect scanId={id} />
    </Suspense>
  );
}
