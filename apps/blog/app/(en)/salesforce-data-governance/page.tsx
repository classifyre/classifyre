import { TopicPage } from "@/components/topic/topic-page";
import { topicMetadata } from "@/lib/topic-metadata";

import "../../landing.css";

export const metadata = topicMetadata("en", "salesforce-data-governance");

export default function SalesforceDataGovernancePage() {
  return <TopicPage locale="en" id="salesforce-data-governance" />;
}
