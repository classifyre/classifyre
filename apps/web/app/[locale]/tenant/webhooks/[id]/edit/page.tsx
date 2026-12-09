import type { Metadata } from "next";
import { WebhookEditorPage } from "@/components/webhooks/webhook-editor-page";
import { NO_INDEX } from "@/lib/seo-metadata";

export const metadata: Metadata = { title: "Edit webhook", robots: NO_INDEX };

export default function EditWebhookRoute() {
  return <WebhookEditorPage mode="edit" />;
}
