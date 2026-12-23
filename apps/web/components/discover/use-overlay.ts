"use client";

import * as React from "react";
import {
  api,
  type ExploreOverlayRequestDto,
  type ExploreOverlayResponseDto,
  type ExploreOverviewResponseDto,
  type SearchAssetsRequestInputDto,
} from "@workspace/api-client";
import { getTerm, listSchemes } from "@/lib/semantic-api";
import type { MapOverlay } from "@/lib/map-overlay";

/**
 * The glossary or the duplicates of the cards drawn. Read after the level, so
 * the map never waits for it; an answer for other cards is never shown.
 */
export function useOverlay(
  request: SearchAssetsRequestInputDto | null,
  data: ExploreOverviewResponseDto | null,
  by: MapOverlay | null,
): { overlay: ExploreOverlayResponseDto | null; loading: boolean; failed: boolean } {
  const key = by && request && data ? JSON.stringify([by, request, data.at, data.nodes.map((n) => n.key)]) : null;
  const [state, setState] = React.useState<{ key: string | null; overlay: ExploreOverlayResponseDto | null }>({
    key: null,
    overlay: null,
  });

  React.useEffect(() => {
    if (!key || !request || !data || !by) return;
    const controller = new AbortController();
    const { page: _page, ...question } = request as SearchAssetsRequestInputDto & { page?: unknown };
    const body = {
      ...question,
      ...(data.at ? { at: data.at } : {}),
      by,
      cards: data.nodes.map((n) => n.key),
    } as ExploreOverlayRequestDto;
    api.explore
      .exploreControllerOverlay({ exploreOverlayRequestDto: body }, { signal: controller.signal })
      .then((overlay) => setState({ key, overlay }))
      .catch(() => {
        if (!controller.signal.aborted) setState({ key, overlay: null });
      });
    return () => controller.abort();
    // `key` stands for the question, the place and its cards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const current = key !== null && state.key === key;
  return {
    overlay: current ? state.overlay : null,
    loading: key !== null && !current,
    failed: current && !state.overlay,
  };
}

/** What the terms, schemes and Data Products filtered by are called, by key. */
export function useMeaningNames(terms: string[], schemes: string[], products: string[]): Map<string, string> {
  const [names, setNames] = React.useState<Map<string, string>>(new Map());
  const key = JSON.stringify([terms, schemes, products]);
  React.useEffect(() => {
    let live = true;
    const add = (found: Array<[string, string]>) => {
      if (live && found.length) setNames((known) => new Map([...known, ...found]));
    };
    if (schemes.length) {
      listSchemes()
        .then((all) => add(all.map((s) => [`scheme:${s.key}`, s.name])))
        .catch(() => undefined);
    }
    // A term that is gone keeps its key as its name.
    for (const term of terms) {
      getTerm(term)
        .then((found) => add([[`term:${term}`, found.term]]))
        .catch(() => undefined);
    }
    for (const slug of products) {
      api.dataProducts
        .dataProductsControllerGet({ id: slug })
        .then((found) => add([[`product:${slug}`, found.name]]))
        .catch(() => undefined);
    }
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return names;
}
