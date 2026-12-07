"use client";

import * as React from "react";
import {
  api,
  type ExploreOverviewRequestDto,
  type ExploreOverviewResponseDto,
  type SearchAssetsRequestInputDto,
} from "@workspace/api-client";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";

/**
 * The Discover Assets map for the asset list's question: the same filters,
 * the nodes opened (`expand`, null for the server's choice) and whether only
 * assets with lineage count. Waits a moment for typing to settle, and drops
 * an answer a newer question has overtaken.
 */
export function useOverview(
  request: SearchAssetsRequestInputDto | null,
  expand: string[] | null,
  connectedOnly: boolean,
): {
  data: ExploreOverviewResponseDto | null;
  loading: boolean;
  error: string | null;
} {
  const [data, setData] = React.useState<ExploreOverviewResponseDto | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const key = JSON.stringify([request, expand, connectedOnly]);

  React.useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError(null);
      // The map has no pages: the list's paging stays the list's.
      const { page: _page, ...question } = request as SearchAssetsRequestInputDto & { page?: unknown };
      const body = {
        ...question,
        ...(expand ? { expand } : {}),
        ...(connectedOnly ? { connectedOnly } : {}),
      } as ExploreOverviewRequestDto;
      api.explore
        .exploreControllerOverview({ exploreOverviewRequestDto: body }, { signal: controller.signal })
        .then((res) => setData(res))
        .catch(async (err: unknown) => {
          if (controller.signal.aborted) return;
          setError(await extractApiErrorMessage(err, "The map could not be loaded."));
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
    // `key` stands for the request, what is opened and the switch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return { data, loading, error };
}
