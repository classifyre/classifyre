import type { Metadata } from "next";
import { TenantWebhooksPage } from "@/components/webhooks/tenant-webhooks-page";
import { NO_INDEX } from "@/lib/seo-metadata";

export const metadata: Metadata = { title: "Webhooks", robots: NO_INDEX };

export default function TenantWebhooksRoute() {
  return <TenantWebhooksPage />;
}
