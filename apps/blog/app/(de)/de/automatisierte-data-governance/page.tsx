import { TopicPage } from "@/components/topic/topic-page";
import { topicMetadata } from "@/lib/topic-metadata";

import "../../../landing.css";

export const metadata = topicMetadata("de", "automated-data-governance");

export default function AutomatisierteDataGovernancePage() {
  return <TopicPage locale="de" id="automated-data-governance" />;
}
