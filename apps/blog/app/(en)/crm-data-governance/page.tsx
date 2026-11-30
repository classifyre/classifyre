import { TopicPage } from "@/components/topic/topic-page";
import { topicMetadata } from "@/lib/topic-metadata";

import "../../landing.css";

export const metadata = topicMetadata("en", "crm-data-governance");

export default function CrmDataGovernancePage() {
  return <TopicPage locale="en" id="crm-data-governance" />;
}
