"use client";

import { useParams } from "next/navigation";
import { NamespaceRedirect } from "@/components/namespace-redirect";

const SETTINGS = { tab: "duplicates" };
const MAP = { tab: "explore", by: "duplicates" };

/**
 * Duplicate review is gone: duplicates are found by themselves. Its links and
 * bookmarks land where the same thing is now: tuning in the settings, one pair
 * in Explore, everything else on the asset map, coloured by duplicates.
 */
export default function DuplicatesRedirect() {
  const { path = [] } = useParams<{ path?: string[] }>();
  const [section, id] = path;
  if (section === "tune") {
    return <NamespaceRedirect to="/settings" set={SETTINGS} />;
  }
  const pair = section === "pairs" ? decodeURIComponent(id ?? "").split("..") : [];
  if (pair.length === 2 && pair.every(Boolean)) {
    return <NamespaceRedirect to={`/assets?tab=explore&seeds=${pair.map(encodeURIComponent).join(",")}&view=duplicates`} />;
  }
  return <NamespaceRedirect to="/assets" set={MAP} />;
}
