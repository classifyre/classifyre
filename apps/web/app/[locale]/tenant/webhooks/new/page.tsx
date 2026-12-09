import type { Metadata } from "next";
import { WebhookEditorPage } from "@/components/webhooks/webhook-editor-page";
import { NO_INDEX } from "@/lib/seo-metadata";

export const metadata: Metadata = { title: "New webhook", robots: NO_INDEX };

export default function NewWebhookRoute() {
  return <WebhookEditorPage mode="create" />;
}
