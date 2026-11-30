import { TopicPage } from "@/components/topic/topic-page";
import { topicMetadata } from "@/lib/topic-metadata";

import "../../../landing.css";

export const metadata = topicMetadata("de", "salesforce-data-governance");

export default function SalesforceDatenMaskierenPage() {
  return <TopicPage locale="de" id="salesforce-data-governance" />;
}
