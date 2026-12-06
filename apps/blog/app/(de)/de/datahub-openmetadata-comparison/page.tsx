import { TopicPage } from "@/components/topic/topic-page";
import { topicMetadata } from "@/lib/topic-metadata";

import "../../../landing.css";

export const metadata = topicMetadata("de", "datahub-openmetadata-comparison");

export default function DeDataHubOpenMetadataComparisonPage() {
  return <TopicPage locale="de" id="datahub-openmetadata-comparison" />;
}
