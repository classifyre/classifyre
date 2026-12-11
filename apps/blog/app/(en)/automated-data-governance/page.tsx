import { TopicPage } from "@/components/topic/topic-page";
import { topicMetadata } from "@/lib/topic-metadata";

import "../../landing.css";

export const metadata = topicMetadata("en", "automated-data-governance");

export default function AutomatedDataGovernancePage() {
  return <TopicPage locale="en" id="automated-data-governance" />;
}
