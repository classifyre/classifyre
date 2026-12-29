"use client";

import { api } from "@workspace/api-client";
import { useTranslation } from "@/hooks/use-translation";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import {
  PurgeActionDialog,
  type PurgeActionProps,
} from "@/components/purge-action-dialog";

export function PurgeAssetsAction({ sourceId, ...rest }: PurgeActionProps) {
  const { t } = useTranslation();
  return (
    <PurgeActionDialog
      {...rest}
      logLabel="purge assets"
      testIdPrefix="btn-purge-assets"
      buttonLabel={t("sources.purgeAssets.button")}
      title={t("sources.purgeAssets.title")}
      cannotUndo={t("sources.purgeAssets.cannotUndo")}
      permanentTitle={t("sources.purgeAssets.permanentTitle")}
      permanentBody={`${t("sources.purgeAssets.permanentBody")} ${t("sources.purgeAssets.governedKept")}`}
      confirmLabel={t("sources.purgeAssets.confirm")}
      onConfirm={async () => {
        const result = await api.sources.sourcesControllerPurgeAssets({
          id: sourceId,
        });
        return result.keptGoverned > 0
          ? t("sources.purgeAssets.successKept", {
              purged: result.purgedAssets,
              kept: result.keptGoverned,
            })
          : t("sources.purgeAssets.success");
      }}
      formatError={(error) =>
        extractApiErrorMessage(error, t("sources.purgeAssets.failed"))
      }
    />
  );
}
