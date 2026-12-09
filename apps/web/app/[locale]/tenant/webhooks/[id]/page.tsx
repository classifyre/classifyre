import type { Metadata } from "next";
import { WebhookDetailPage } from "@/components/webhooks/webhook-detail-page";
import { NO_INDEX } from "@/lib/seo-metadata";

export const metadata: Metadata = { title: "Webhook", robots: NO_INDEX };

export default function WebhookRoute() {
  return <WebhookDetailPage />;
}
