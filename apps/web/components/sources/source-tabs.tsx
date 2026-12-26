"use client";

import Link from "next/link";
import { TabsList, TabsTrigger } from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";
import { useNsPath } from "@/lib/ns-path";

const TABS = [
  ["overview", "sources.detail.tabOverview"],
  ["scans", "scans.title", "source-scans-tab"],
  ["findings", "sources.detail.tabFindings"],
  ["governance", "governance.tab", "source-governance-tab"],
  ["assets", "sources.detail.tabAssets"],
  ["connections", "sources.detail.tabConnections"],
  ["data", "sources.detail.tabData", "source-data-tab-trigger"],
] as const;

/**
 * The tabs of a source. With `linkTo` they lead back to its page: for a page
 * inside the source, such as one of its scans.
 */
export function SourceTabsList({ linkTo }: { linkTo?: string }) {
  const { t } = useTranslation();
  const href = useNsPath();
  return (
    <TabsList className="h-auto max-w-full justify-start overflow-x-auto rounded-[4px] border-2 border-border bg-background p-1">
      {TABS.map(([value, label, testId]) => (
        <TabsTrigger
          key={value}
          value={value}
          className="flex-none rounded-[3px]"
          data-testid={testId}
          asChild={Boolean(linkTo)}
        >
          {linkTo ? (
            <Link href={href(`/sources/${linkTo}?tab=${value}`)}>
              {t(label)}
            </Link>
          ) : (
            t(label)
          )}
        </TabsTrigger>
      ))}
    </TabsList>
  );
}
