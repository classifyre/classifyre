import { getDetectorDocBySlug } from "@workspace/schemas/detector-docs";
import { DetectorDocView } from "./detector-doc-view";

export function DetectorDocBySlug({ slug }: { slug: string }) {
  const detector = getDetectorDocBySlug(slug);
  if (!detector) {
    return null;
  }
  return <DetectorDocView detector={detector} />;
}
