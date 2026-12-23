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
 * One level of the Discover Assets map: the filters' question, the place
 * (`at`, null for the top) and an asset that must have a card. The last
 * answer stays until the next one, and an overtaken one is dropped.
 */
export function useOverview(
  request: SearchAssetsRequestInputDto | null,
  at: string | null,
  pick: string | null,
): {
  data: ExploreOverviewResponseDto | null;
  loading: boolean;
  error: string | null;
} {
  const [data, setData] = React.useState<ExploreOverviewResponseDto | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const key = JSON.stringify([request, at, pick]);

  React.useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    // The map has no pages: the list's paging stays the list's.
    const { page: _page, ...question } = request as SearchAssetsRequestInputDto & { page?: unknown };
    const body = {
      ...question,
      ...(at ? { at } : {}),
      ...(pick ? { pick: [pick] } : {}),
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
    return () => controller.abort();
    // `key` stands for the question, the place and the pick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return { data, loading, error };
}
