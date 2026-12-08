import { TopicPage } from "@/components/topic/topic-page";
import { topicMetadata } from "@/lib/topic-metadata";

import "../../../landing.css";

export const metadata = topicMetadata("de", "delta-sharing-alternative");

export default function DeltaSharingAlternativeDePage() {
  return <TopicPage locale="de" id="delta-sharing-alternative" />;
}
