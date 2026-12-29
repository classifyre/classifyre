"use client";

import { api } from "@workspace/api-client";
import { useTranslation } from "@/hooks/use-translation";
import {
  PurgeActionDialog,
  type PurgeActionProps,
} from "@/components/purge-action-dialog";

export function PurgeFindingsAction({ sourceId, ...rest }: PurgeActionProps) {
  const { t } = useTranslation();
  return (
    <PurgeActionDialog
      {...rest}
      logLabel="purge findings"
      testIdPrefix="btn-purge-findings"
      buttonLabel={t("sources.purgeFindings.button")}
      title={t("sources.purgeFindings.title")}
      cannotUndo={t("sources.purgeFindings.cannotUndo")}
      permanentTitle={t("sources.purgeFindings.permanentTitle")}
      permanentBody={t("sources.purgeFindings.permanentBody")}
      confirmLabel={t("sources.purgeFindings.confirm")}
      onConfirm={async () => {
        await api.sources.sourcesControllerPurgeFindings({ id: sourceId });
        return t("sources.purgeFindings.success");
      }}
      formatError={(error) =>
        error instanceof Error
          ? error.message
          : t("sources.purgeFindings.failed")
      }
    />
  );
}
