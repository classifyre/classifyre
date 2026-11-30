import { TopicPage } from "@/components/topic/topic-page";
import { topicMetadata } from "@/lib/topic-metadata";

import "../../../landing.css";

export const metadata = topicMetadata("de", "crm-data-governance");

export default function CrmDatenzugriffPage() {
  return <TopicPage locale="de" id="crm-data-governance" />;
}
