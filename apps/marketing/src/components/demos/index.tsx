import type { Locale } from "@site/src/lib/locale";
import { AccessDemo } from "@site/src/components/demos/access-demo";
import { AgentsDemo } from "@site/src/components/demos/agents-demo";
import { CrmDemo } from "@site/src/components/demos/crm-demo";
import { BiDemo } from "@site/src/components/demos/bi-demo";
import { DiscoverDemo } from "@site/src/components/demos/discover-demo";
import { GovernDemo } from "@site/src/components/demos/govern-demo";
import { QueryDemo } from "@site/src/components/demos/query-demo";
import { ShareDemo } from "@site/src/components/demos/share-demo";
import { TrustVersioningDemo } from "@site/src/components/demos/trust-versioning-demo";
import { RedactionSheet } from "@site/src/components/landing/redaction-sheet";

/** The self-running product demos, by name. */
export type DemoId =
  | "discover"
  | "access"
  | "query"
  | "govern"
  | "bi"
  | "share"
  | "trust-versioning"
  | "mask"
  | "crm"
  | "agents";

export function Demo({
  id,
  locale,
  caption,
}: {
  id: DemoId;
  locale: Locale;
  caption?: string;
}) {
  switch (id) {
    case "discover":
      return <DiscoverDemo locale={locale} caption={caption} />;
    case "access":
      return <AccessDemo locale={locale} caption={caption} />;
    case "query":
      return <QueryDemo locale={locale} caption={caption} />;
    case "govern":
      return <GovernDemo locale={locale} caption={caption} />;
    case "bi":
      return <BiDemo locale={locale} caption={caption} />;
    case "share":
      return <ShareDemo locale={locale} caption={caption} />;
    case "trust-versioning":
      return <TrustVersioningDemo locale={locale} caption={caption} />;
    case "crm":
      return <CrmDemo locale={locale} caption={caption} />;
    case "agents":
      return <AgentsDemo locale={locale} caption={caption} />;
    case "mask":
      return <RedactionSheet locale={locale} badge={false} />;
  }
}
