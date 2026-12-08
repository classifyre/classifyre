import { TopicPage } from "@/components/topic/topic-page";
import { topicMetadata } from "@/lib/topic-metadata";

import "../../landing.css";

export const metadata = topicMetadata("en", "delta-sharing-alternative");

export default function DeltaSharingAlternativePage() {
  return <TopicPage locale="en" id="delta-sharing-alternative" />;
}
