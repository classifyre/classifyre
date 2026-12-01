"use client";

import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { api, DetectorColumnClassification } from "@workspace/api-client";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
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

/** What a detector protects, and how. */
export interface ColumnSensitivity {
  level: DetectorColumnClassification | null;
  /** For a finding about a whole table; empty: every column. */
  columns: string[];
}

export const NO_SENSITIVITY: ColumnSensitivity = { level: null, columns: [] };

const parseColumns = (text: string) =>
  text
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);

/**
 * What a column holds when the detector finds something
 * (docs/prd/GOV-governed-data-assets.md §5.1), what that does to the column
 * for people who do not read it in clear, and, for a detector that can judge
 * a whole table, which of its columns.
 */
export function DetectorColumnSensitivityField({
  value,
  onChange,
  wholeTable,
  disabled,
  floor = null,
}: {
  value: ColumnSensitivity;
  onChange: (value: ColumnSensitivity) => void;
  /** It can report something about a whole table, not one column of it. */
  wholeTable: boolean;
  disabled?: boolean;
  /** The lowest level the viewer may choose; the API refuses a lower one. */
  floor?: DetectorColumnClassification | null;
}) {
  const { t } = useTranslation();
  const id = useId();
  const { level, columns } = value;
  // As typed, so a comma or a space is not taken away while typing.
  const [text, setText] = useState(columns.join(", "));
  const columnsKey = columns.join("\n");
  useEffect(() => {
    setText((current) =>
      parseColumns(current).join("\n") === columnsKey
        ? current
        : columns.join(", "),
    );
    // Sync when columns change externally (e.g. API normalization or reload).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [columnsKey]);
  const access = columnAccessFor({
    access: null,
    maskKind: null,
    classification: level,
  });
  return (
    <div className="space-y-2" data-testid="detector-column-sensitivity">
      <Label htmlFor={id}>{t("detectors.columnSensitivity.title")}</Label>
      <p className="text-sm text-muted-foreground">
        {t(
          wholeTable
            ? "detectors.columnSensitivity.tableDescription"
            : "detectors.columnSensitivity.description",
        )}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Select
          value={level ?? NONE}
          disabled={disabled}
          onValueChange={(next) =>
            onChange({
              columns,
              level:
                next === NONE ? null : (next as DetectorColumnClassification),
            })
          }
        >
          <SelectTrigger id={id} className="w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE} disabled={floor !== null}>
              {t("detectors.columnSensitivity.none")}
            </SelectItem>
            {LEVELS.map((option, rank) => (
              <SelectItem
                key={option}
                value={option}
                disabled={floor !== null && rank < LEVELS.indexOf(floor)}
              >
                {t(`governance.classification.${option}` as TranslationKey)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {level ? (
          <ColumnAccessChip action={access.action} mask={access.mask} />
        ) : null}
      </div>
      {level === "confidential" ? (
        <p className="text-sm text-muted-foreground">
          {t("detectors.columnSensitivity.confidentialHint")}
        </p>
      ) : null}
      {level && wholeTable ? (
        <div className="space-y-2 pt-2">
          <Label htmlFor={`${id}-columns`}>
            {t("detectors.columnSensitivity.columns")}
          </Label>
          <Input
            id={`${id}-columns`}
            className="max-w-xl"
            value={text}
            disabled={disabled}
            placeholder={t("detectors.columnSensitivity.columnsPlaceholder")}
            aria-describedby={`${id}-columns-hint`}
            onChange={(event) => {
              setText(event.target.value);
              onChange({ level, columns: parseColumns(event.target.value) });
            }}
            onBlur={() => setText(columns.join(", "))}
          />
          <p
            id={`${id}-columns-hint`}
            className="text-sm text-muted-foreground"
          >
            {t("detectors.columnSensitivity.columnsHint")}
          </p>
        </div>
      ) : null}
    </div>
  );
}

/**
 * The same for an existing detector, saved on its own, beside its editor: at
 * once where the level is all there is. With columns, both are saved
 * together: a first level alone would protect every column, and choosing
 * some after that takes data.unmask.
 */
export function DetectorColumnSensitivity({
  detectorId,
  value,
  wholeTable,
  onSaved,
}: {
  detectorId: string;
  value: ColumnSensitivity;
  wholeTable: boolean;
  onSaved: (value: ColumnSensitivity) => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(value);
  const [busy, setBusy] = useState(false);
  const valueKey = `${value.level ?? ""}\0${value.columns.join("\n")}`;
  useEffect(() => {
    setDraft(value);
    // Sync draft only when the server value itself changes, not on new object wrappers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detectorId, valueKey]);
  const changed =
    draft.level !== value.level ||
    draft.columns.join("\n") !== value.columns.join("\n");
  // Lowering a level shows the columns it masks (docs/prd/DQ §5.8).
  const mayLower = useCan("data.unmask");
  const save = async (next: ColumnSensitivity) => {
    setBusy(true);
    try {
      const saved = await api.updateCustomDetector(detectorId, {
        columnClassification: next.level,
        ...(wholeTable ? { classifiedColumns: next.columns } : {}),
      });
      const stored = {
        level: saved.columnClassification,
        columns: saved.classifiedColumns,
      };
      setDraft(stored);
      onSaved(stored);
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
    <div className="space-y-4">
      <DetectorColumnSensitivityField
        value={wholeTable ? draft : value}
        wholeTable={wholeTable}
        disabled={busy}
        floor={mayLower ? null : value.level}
        onChange={wholeTable ? setDraft : (next) => void save(next)}
      />
      {wholeTable && changed ? (
        <Button size="sm" disabled={busy} onClick={() => void save(draft)}>
          {t("common.save")}
        </Button>
      ) : null}
    </div>
  );
}
