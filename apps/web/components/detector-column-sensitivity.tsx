"use client";

import { useId, useState } from "react";
import { toast } from "sonner";
import { api, DetectorColumnClassification } from "@workspace/api-client";
import { Label } from "@workspace/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
import { ColumnAccessChip } from "@/components/governance/column-access-chip";
import { useCan } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";
import type { TranslationKey } from "@/i18n";
import { columnAccessFor } from "@/lib/column-access";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";

const NONE = "__none__";
/** Least to most guarded, as the API ranks them. */
const LEVELS = [
  DetectorColumnClassification.Confidential,
  DetectorColumnClassification.Personal,
  DetectorColumnClassification.Sensitive,
  DetectorColumnClassification.Secret,
] as const;

/**
 * What a column holds when the detector finds something in it
 * (docs/prd/GOV-governed-data-assets.md §5.1), and what that does to the
 * column for people who do not read it in clear.
 */
export function DetectorColumnSensitivityField({
  value,
  onChange,
  disabled,
  floor = null,
}: {
  value: DetectorColumnClassification | null;
  onChange: (value: DetectorColumnClassification | null) => void;
  disabled?: boolean;
  /** The lowest level the viewer may choose; the API refuses a lower one. */
  floor?: DetectorColumnClassification | null;
}) {
  const { t } = useTranslation();
  const id = useId();
  const access = columnAccessFor({
    access: null,
    maskKind: null,
    classification: value,
  });
  return (
    <div className="space-y-2" data-testid="detector-column-sensitivity">
      <Label htmlFor={id}>{t("detectors.columnSensitivity.title")}</Label>
      <p className="text-sm text-muted-foreground">
        {t("detectors.columnSensitivity.description")}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Select
          value={value ?? NONE}
          disabled={disabled}
          onValueChange={(next) =>
            onChange(
              next === NONE ? null : (next as DetectorColumnClassification),
            )
          }
        >
          <SelectTrigger id={id} className="w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE} disabled={floor !== null}>
              {t("detectors.columnSensitivity.none")}
            </SelectItem>
            {LEVELS.map((level, rank) => (
              <SelectItem
                key={level}
                value={level}
                disabled={floor !== null && rank < LEVELS.indexOf(floor)}
              >
                {t(`governance.classification.${level}` as TranslationKey)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {value ? (
          <ColumnAccessChip action={access.action} mask={access.mask} />
        ) : null}
      </div>
      {value === "confidential" ? (
        <p className="text-sm text-muted-foreground">
          {t("detectors.columnSensitivity.confidentialHint")}
        </p>
      ) : null}
    </div>
  );
}

/** The same for an existing detector: saved on its own, beside its editor. */
export function DetectorColumnSensitivity({
  detectorId,
  value,
  onSaved,
}: {
  detectorId: string;
  value: DetectorColumnClassification | null;
  onSaved: (value: DetectorColumnClassification | null) => void;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  // Lowering a level shows the columns it masks (docs/prd/DQ §5.8).
  const mayLower = useCan("data.unmask");
  const save = async (next: DetectorColumnClassification | null) => {
    setBusy(true);
    try {
      const saved = await api.updateCustomDetector(detectorId, {
        columnClassification: next,
      });
      onSaved(saved.columnClassification);
      toast.success(t("detectors.saved"));
    } catch (error) {
      toast.error(
        await extractApiErrorMessage(error, t("detectors.failedToSave")),
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <DetectorColumnSensitivityField
      value={value}
      disabled={busy}
      floor={mayLower ? null : value}
      onChange={(next) => void save(next)}
    />
  );
}
