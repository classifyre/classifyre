"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  api,
  SearchRunnersSortByEnum,
  SearchRunnersSortOrderEnum,
  type RunnerDto,
} from "@workspace/api-client";
import { Button } from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";

type Neighbours = { older: string | null; newer: string | null };

/**
 * To the scan before and after this one, of the same source. They take the
 * place of this page in the history: Back leads to where the person came from.
 */
export function ScanNeighbours({
  scan,
  hrefOf,
}: {
  scan: Pick<RunnerDto, "id" | "sourceId" | "triggeredAt">;
  hrefOf: (scanId: string) => string;
}) {
  const { t } = useTranslation();
  const [found, setFound] = React.useState<Neighbours | null>(null);
  const { id, sourceId } = scan;
  const at = new Date(scan.triggeredAt).getTime();

  React.useEffect(() => {
    let alive = true;
    const next = async (older: boolean) => {
      const { items } = await api.searchRunners({
        filters: {
          sourceId: [sourceId],
          ...(older
            ? { triggeredBefore: new Date(at) }
            : { triggeredAfter: new Date(at) }),
        },
        page: {
          skip: 0,
          // The search counts the moment itself in.
          limit: 2,
          sortBy: SearchRunnersSortByEnum.TriggeredAt,
          sortOrder: older
            ? SearchRunnersSortOrderEnum.Desc
            : SearchRunnersSortOrderEnum.Asc,
        },
      });
      return items.find((one) => one.id !== id)?.id ?? null;
    };
    Promise.all([next(true), next(false)])
      .then(([older, newer]) => alive && setFound({ older, newer }))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [id, sourceId, at]);

  if (!found || (!found.older && !found.newer)) return null;
  const link = (to: string | null, label: string, older: boolean) => {
    const content = (
      <>
        {older && <ChevronLeft className="size-4" aria-hidden />}
        {label}
        {!older && <ChevronRight className="size-4" aria-hidden />}
      </>
    );
    return to ? (
      <Button asChild variant="outline" size="sm">
        <Link href={hrefOf(to)} replace scroll={false}>
          {content}
        </Link>
      </Button>
    ) : (
      <Button variant="outline" size="sm" disabled>
        {content}
      </Button>
    );
  };
  return (
    <div className="flex gap-2" data-testid="scan-neighbours">
      {link(found.older, t("scans.older"), true)}
      {link(found.newer, t("scans.newer"), false)}
    </div>
  );
}
