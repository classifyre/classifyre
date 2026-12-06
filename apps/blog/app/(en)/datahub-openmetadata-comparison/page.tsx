import { TopicPage } from "@/components/topic/topic-page";
import { topicMetadata } from "@/lib/topic-metadata";

import "../../landing.css";

export const metadata = topicMetadata("en", "datahub-openmetadata-comparison");

export default function DataHubOpenMetadataComparisonPage() {
  return <TopicPage locale="en" id="datahub-openmetadata-comparison" />;
}
