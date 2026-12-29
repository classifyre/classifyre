"use client";

import * as React from "react";
import { toast } from "sonner";
import type { UpdateIncidentRulesDto } from "@workspace/api-client";
import { Input, Switch } from "@workspace/ui/components";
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

const SIGNALS = ["scanFailures", "workflowFailures", "dataProductHealth", "findingsSpikes"] as const;
/** The API takes the same range. */
const MOST_FAILURES = 20;

/** Settings → General: which signals open an incident, and after how many failures. */
export function IncidentSettingsCard() {
  const { t } = useTranslation();
  const { settings, saving, updateSettings } = useInstanceSettings();
  const canChange = useCan("workspace.settings");
  const [busy, setBusy] = React.useState(false);
  const rules = settings.incidentRules;
  const [failures, setFailures] = React.useState(String(rules.failuresInARow));
  React.useEffect(() => setFailures(String(rules.failuresInARow)), [rules.failuresInARow]);
  const disabled = !canChange || busy || saving;

  const save = async (change: UpdateIncidentRulesDto) => {
    setBusy(true);
    try {
      await updateSettings({ incidentRules: change });
      toast.success(t("incidents.settings.saved"));
    } catch (error) {
      setFailures(String(rules.failuresInARow));
      toast.error(await extractApiErrorMessage(error, t("incidents.settings.failed")));
    } finally {
      setBusy(false);
    }
  };

  const saveFailures = () => {
    const next = Number(failures);
    if (!Number.isInteger(next) || next < 1 || next > MOST_FAILURES) {
      setFailures(String(rules.failuresInARow));
      return;
    }
    if (next !== rules.failuresInARow) void save({ failuresInARow: next });
  };

  return (
    <Card data-testid="incident-settings">
      <CardHeader>
        <CardTitle>{t("incidents.settings.title")}</CardTitle>
        <CardDescription>{t("incidents.settings.description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {SIGNALS.map((signal) => (
          <SettingRow
            key={signal}
            title={t(`incidents.settings.${signal}`)}
            description={t(`incidents.settings.${signal}Desc`)}
          >
            <Switch
              checked={rules[signal]}
              disabled={disabled}
              onCheckedChange={(checked) => void save({ [signal]: checked })}
              aria-label={t(`incidents.settings.${signal}`)}
              data-testid={`incident-settings-${signal}`}
            />
          </SettingRow>
        ))}
        <SettingRow
          title={t("incidents.settings.failuresInARow")}
          description={t("incidents.settings.failuresInARowDesc")}
        >
          <Input
            type="number"
            min={1}
            max={MOST_FAILURES}
            value={failures}
            disabled={disabled || !(rules.scanFailures || rules.workflowFailures)}
            onChange={(e) => setFailures(e.target.value)}
            onBlur={saveFailures}
            onKeyDown={(e) => e.key === "Enter" && saveFailures()}
            aria-label={t("incidents.settings.failuresInARow")}
            className="h-9 w-20 shrink-0"
            data-testid="incident-settings-failures"
          />
        </SettingRow>
      </CardContent>
    </Card>
  );
}

function SettingRow({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-[4px] border border-border bg-muted/20 px-3 py-2">
      <div>
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      {children}
    </div>
  );
}
