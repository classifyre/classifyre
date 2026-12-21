"use client";

import * as React from "react";
import { toast } from "sonner";
import { Switch } from "@workspace/ui/components";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card";
import { useInstanceSettings } from "@/components/instance-settings-provider";
import { useCan } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";

/**
 * Settings → General: what the Certified badge of a Data Product promises in
 * this workspace.
 */
export function DataProductSettingsCard() {
  const { t } = useTranslation();
  const { settings, saving, updateSettings } = useInstanceSettings();
  const canChange = useCan("workspace.settings");
  const [busy, setBusy] = React.useState(false);

  const toggle = async (checked: boolean) => {
    setBusy(true);
    try {
      await updateSettings({ certifiedNeedsGovernedInputs: checked });
      toast.success(t("dataProducts.settings.saved"));
    } catch (error) {
      toast.error(
        await extractApiErrorMessage(error, t("dataProducts.settings.failed")),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card data-testid="data-product-settings">
      <CardHeader>
        <CardTitle>{t("dataProducts.settings.title")}</CardTitle>
        <CardDescription>{t("dataProducts.settings.description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex items-center justify-between gap-3 rounded-[4px] border border-border bg-muted/20 px-3 py-2">
          <div>
            <p className="text-sm font-medium">
              {t("dataProducts.settings.governedInputs")}
            </p>
            <p className="text-xs text-muted-foreground">
              {t("dataProducts.settings.governedInputsDesc")}
            </p>
          </div>
          <Switch
            checked={settings.certifiedNeedsGovernedInputs}
            disabled={!canChange || busy || saving}
            onCheckedChange={(checked) => void toggle(checked)}
            aria-label={t("dataProducts.settings.governedInputs")}
            data-testid="dp-settings-governed-inputs"
          />
        </div>
      </CardContent>
    </Card>
  );
}
