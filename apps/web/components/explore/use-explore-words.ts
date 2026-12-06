"use client";

import * as React from "react";
import { EXPLORE_KINDS, type ExploreWords } from "@workspace/case-board/explore";
import { useTranslation } from "@/hooks/use-translation";
import type { TranslationKey } from "@/i18n";

/**
 * Every word Explore's canvas shows, translated. Shared by Explore and by
 * Visual Schema's lineage overlay, which draws Explore's column lines.
 * `walk` says what a double click does: add a starting point on Explore's
 * own page, dive in elsewhere.
 */
export function useExploreWords(onPage = true): ExploreWords {
  const { t } = useTranslation();
  return React.useMemo<ExploreWords>(
    () => ({
      kinds: Object.fromEntries(EXPLORE_KINDS.map((k) => [k, t(`explore.kind.${k}` as TranslationKey)])) as ExploreWords["kinds"],
      lanes: {
        duplicates: t("explore.lane.duplicates"),
        similar: t("explore.lane.similar"),
        terms: t("explore.lane.terms"),
        meaning: t("explore.lane.meaning"),
        alike: t("explore.lane.alike"),
        links: t("explore.lane.links"),
      },
      where: (side, depth) => t(side === "up" ? "explore.where.up" : "explore.where.down", { count: depth }),
      walk: onPage ? t("explore.walk") : t("explore.walkDive"),
      elsewhere: t("explore.elsewhere"),
      caseMark: t("explore.caseMark"),
      inCase: t("explore.inCase"),
      watchMark: t("explore.watchMark"),
      watched: t("explore.watchedLead"),
      concept: t("explore.concept"),
      entity: t("explore.entity"),
      yours: t("explore.yours"),
      zoomIn: t("explore.zoomIn"),
      zoomOut: t("explore.zoomOut"),
      zoomReset: t("explore.zoomReset"),
      fit: t("explore.fit"),
      zoomSelection: t("explore.zoomSelection"),
      minimap: t("explore.minimap"),
      moreColumns: (count) => t("explore.columns.more", { count }),
      fewerColumns: t("explore.columns.fewer"),
      continues: t("explore.columns.continues"),
      transforms: {
        IDENTITY: t("explore.columns.transform.IDENTITY"),
        TRANSFORMED: t("explore.columns.transform.TRANSFORMED"),
        AGGREGATED: t("explore.columns.transform.AGGREGATED"),
        MAPPED: t("explore.columns.transform.MAPPED"),
      },
    }),
    [onPage, t],
  );
}
