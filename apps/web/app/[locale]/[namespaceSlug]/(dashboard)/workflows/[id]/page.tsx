import { WorkflowPage } from "@/components/workflows/workflow-page";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <WorkflowPage key={id} id={id} />;
}
