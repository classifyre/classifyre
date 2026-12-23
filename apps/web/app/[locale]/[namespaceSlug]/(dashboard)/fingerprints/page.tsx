"use client";

import { NamespaceRedirect } from "@/components/namespace-redirect";

const MAP = { tab: "explore", by: "duplicates" };

/** An older address of the duplicates: the asset map, coloured by them. */
export default function FingerprintsRedirect() {
  return <NamespaceRedirect to="/assets" set={MAP} />;
}
