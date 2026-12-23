"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  ChevronDown,
  Copy,
  Equal,
  Gauge,
  Loader2,
  Plus,
  RefreshCw,
  Scale,
  Trash2,
  Unlink2,
} from "lucide-react";
import {
  api,
  type CorrelationConfigResponseDto,
  type CorrelationStatusResponseDto,
  type ExclusionRuleDto,
} from "@workspace/api-client";
import {
  Badge,
  Button,
  Card,
  CardContent,
  Checkbox,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Slider,
} from "@workspace/ui/components";
import { ChoiceTiles } from "@/components/choice-tiles";
import { FeatureSwitchesCard } from "@/components/maintenance/feature-switches-card";
import { useCan } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";
import { useWorkspaceFeatures } from "@/hooks/use-workspace-features";
import {
  COMMON_VALUE_MAX,
  COMMON_VALUE_MIN,
  clampCount,
  clampWeight,
  presetOf,
  STRICTNESS,
  withDuplicateMin,
  withRelatedMin,
  type Strictness,
} from "@/lib/duplicate-settings";
import { formatDate } from "@/lib/date";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { useNsPath } from "@/lib/ns-path";

const HEADING = "font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground";
const POLL_MS = 3_000;
/** After this, stop saying "checking": the scan queue may be busy for longer. */
const POLL_LIMIT_MS = 10 * 60_000;

/** What can be changed, as one value: compared as a whole to know if it was. */
interface Draft {
  relatedMin: number;
  duplicateMin: number;
  matchIdentical: boolean;
  matchValues: boolean;
  matchSpelling: boolean;
  matchRepeatedText: boolean;
  commonValueMax: number;
  defaultWeight: number;
  labelWeights: Record<string, number>;
  exclusions: ExclusionRuleDto[];
}

type MatchKey = "matchIdentical" | "matchValues" | "matchSpelling" | "matchRepeatedText";

const toDraft = (c: CorrelationConfigResponseDto): Draft => ({
  relatedMin: c.relatedMin,
  duplicateMin: c.duplicateMin,
  matchIdentical: c.matchIdentical,
  matchValues: c.matchValues,
  matchSpelling: c.matchSpelling,
  matchRepeatedText: c.matchRepeatedText,
  commonValueMax: c.commonValueMax,
  defaultWeight: c.defaultWeight,
  labelWeights: Object.fromEntries(c.labels.map((l) => [l.label, l.weight])),
  exclusions: c.exclusions ?? [],
});

/**
 * Settings → Duplicates: whether duplicates are found, and how. Found by
 * themselves after every scan; nothing here is a queue to work through. The
 * first card is the switch and what there is right now, the second what counts
 * as a duplicate, simple first and the numbers behind it under Advanced.
 */
export function DuplicateSettings() {
  const { t } = useTranslation();
  const nsPath = useNsPath();
  const readOnly = !useCan("correlation.manage");
  const features = useWorkspaceFeatures();
  const off = features.isOff("duplicates");
  const embeddingsOff = features.isOff("embeddings");

  const [config, setConfig] = React.useState<CorrelationConfigResponseDto | null>(null);
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  const load = React.useCallback(() => {
    setFailed(false);
    api.correlation
      .correlationControllerGetConfig()
      .then((c) => {
        setConfig(c);
        setDraft(toDraft(c));
      })
      .catch(() => setFailed(true));
  }, []);
  React.useEffect(() => load(), [load]);

  const check = useDuplicateCheck();

  const dirty = React.useMemo(
    () => Boolean(config && draft && JSON.stringify(toDraft(config)) !== JSON.stringify(draft)),
    [config, draft],
  );
  const change = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      const saved = await api.correlation.correlationControllerUpdateConfig({
        updateCorrelationConfigDto: draft,
      });
      setConfig(saved);
      setDraft(toDraft(saved));
      if (saved.enabled) {
        toast.success(t("duplicates.settings.saved"));
        check.follow();
      } else {
        toast.success(t("duplicates.settings.savedOff"));
      }
    } catch (error) {
      toast.error(await extractApiErrorMessage(error, t("duplicates.settings.saveFailed")));
    } finally {
      setSaving(false);
    }
  };

  const matches: Array<{ key: MatchKey; disabled?: boolean; note?: React.ReactNode }> = [
    { key: "matchIdentical" },
    { key: "matchValues" },
    {
      key: "matchSpelling",
      disabled: !draft?.matchValues,
      note: draft && !draft.matchValues ? t("duplicates.settings.spellingNeedsValues") : null,
    },
    {
      key: "matchRepeatedText",
      note: embeddingsOff ? (
        <Link href={nsPath("/settings?tab=ai")} className="underline underline-offset-2 hover:no-underline">
          {t("duplicates.settings.textNeedsEmbeddings")}
        </Link>
      ) : null,
    },
  ];

  return (
    <>
      <FeatureSwitchesCard only="duplicates">
        <CheckStatus check={check} readOnly={readOnly} off={off} />
      </FeatureSwitchesCard>

      <Card className="panel-card rounded-[6px]">
        <CardContent className="space-y-6 p-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Copy className="h-4 w-4" aria-hidden />
              <p className="text-xs font-mono uppercase tracking-[0.14em]">{t("duplicates.settings.title")}</p>
            </div>
            <p className="max-w-prose text-xs text-muted-foreground">{t("duplicates.settings.subtitle")}</p>
          </div>

          {failed ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm text-muted-foreground">{t("duplicates.settings.loadFailed")}</p>
              <Button type="button" size="sm" variant="outline" className="h-8 rounded-[4px]" onClick={load}>
                {t("features.retry")}
              </Button>
            </div>
          ) : !draft || !config ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              {t("features.loading")}
            </p>
          ) : (
            <>
              <section className="space-y-2">
                <h3 className={HEADING}>{t("duplicates.settings.strictness.title")}</h3>
                <ChoiceTiles<Strictness>
                  label={t("duplicates.settings.strictness.title")}
                  testId="duplicate-strictness"
                  value={presetOf(draft)}
                  onChange={(value) => change(STRICTNESS[value])}
                  options={[
                    { value: "strict", icon: Equal, disabled: readOnly, label: t("duplicates.settings.strictness.strict"), hint: t("duplicates.settings.strictness.strictHint") },
                    { value: "balanced", icon: Scale, disabled: readOnly, label: t("duplicates.settings.strictness.balanced"), hint: t("duplicates.settings.strictness.balancedHint") },
                    { value: "loose", icon: Unlink2, disabled: readOnly, label: t("duplicates.settings.strictness.loose"), hint: t("duplicates.settings.strictness.looseHint") },
                  ]}
                />
                {presetOf(draft) === null && (
                  <p className="text-xs text-muted-foreground" data-testid="duplicate-strictness-custom">
                    {t("duplicates.settings.strictness.custom", {
                      duplicate: Math.round(draft.duplicateMin * 100),
                      related: Math.round(draft.relatedMin * 100),
                    })}
                  </p>
                )}
              </section>

              <section className="space-y-2">
                <h3 className={HEADING}>{t("duplicates.settings.matches.title")}</h3>
                <ul className="divide-y divide-border rounded-[4px] border border-border">
                  {matches.map(({ key, disabled, note }) => (
                    <li key={key} className="p-3">
                      <label className="flex items-start gap-3">
                        <Checkbox
                          className="mt-0.5"
                          checked={draft[key] && !disabled}
                          disabled={readOnly || disabled}
                          onCheckedChange={(checked) => change({ [key]: checked === true })}
                          data-testid={`duplicate-${key}`}
                        />
                        <span className="min-w-0 space-y-0.5">
                          <span className="block text-sm font-medium">{t(`duplicates.settings.matches.${key}`)}</span>
                          <span className="block text-xs text-muted-foreground">
                            {t(`duplicates.settings.matches.${key}Hint`)}
                          </span>
                          {note && <span className="block text-xs text-amber-800 dark:text-amber-300">{note}</span>}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </section>

              <IgnoreRules
                rules={draft.exclusions}
                labels={config.labels.map((l) => l.label)}
                readOnly={readOnly}
                onChange={(exclusions) => change({ exclusions })}
              />

              <Collapsible className="border-t border-border pt-4">
                <CollapsibleTrigger className="group flex items-center gap-2 text-sm font-medium" data-testid="duplicate-advanced">
                  <ChevronDown className="h-4 w-4 -rotate-90 transition-transform group-data-[state=open]:rotate-0" aria-hidden />
                  {t("duplicates.settings.advanced.title")}
                </CollapsibleTrigger>
                <CollapsibleContent className="space-y-6 pt-4">
                  <div className="grid gap-6 md:grid-cols-2">
                    <Threshold
                      id="duplicate-min"
                      label={t("duplicates.settings.advanced.duplicateMin")}
                      hint={t("duplicates.settings.advanced.duplicateMinHint")}
                      value={draft.duplicateMin}
                      disabled={readOnly}
                      onChange={(value) => change(withDuplicateMin(draft, value))}
                    />
                    <Threshold
                      id="related-min"
                      label={t("duplicates.settings.advanced.relatedMin")}
                      hint={t("duplicates.settings.advanced.relatedMinHint")}
                      value={draft.relatedMin}
                      disabled={readOnly}
                      onChange={(value) => change(withRelatedMin(draft, value))}
                    />
                  </div>
                  <NumberRow
                    id="duplicate-common"
                    label={t("duplicates.settings.advanced.common")}
                    hint={t("duplicates.settings.advanced.commonHint", { max: COMMON_VALUE_MAX.toLocaleString() })}
                    value={draft.commonValueMax}
                    min={COMMON_VALUE_MIN}
                    max={COMMON_VALUE_MAX}
                    clamp={clampCount}
                    disabled={readOnly}
                    onChange={(commonValueMax) => change({ commonValueMax })}
                  />
                  <section className="space-y-3">
                    <div className="space-y-1">
                      <h3 className={HEADING}>{t("duplicates.settings.advanced.weights")}</h3>
                      <p className="max-w-prose text-xs text-muted-foreground">
                        {t("duplicates.settings.advanced.weightsHint")}
                      </p>
                    </div>
                    <NumberRow
                      id="duplicate-default-weight"
                      label={t("duplicates.settings.advanced.defaultWeight")}
                      hint={t("duplicates.settings.advanced.defaultWeightHint")}
                      value={draft.defaultWeight}
                      min={0}
                      max={100}
                      clamp={clampWeight}
                      disabled={readOnly}
                      onChange={(defaultWeight) => change({ defaultWeight })}
                    />
                    {config.labels.length === 0 ? (
                      <p className="text-xs text-muted-foreground">{t("duplicates.settings.advanced.noLabels")}</p>
                    ) : (
                      <ul className="grid max-h-80 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
                        {/* What this workspace's findings carry first; weights
                            kept for labels no longer in the data after. */}
                        {[...config.labels]
                          .sort((a, b) => Number(b.inUse) - Number(a.inUse) || a.label.localeCompare(b.label))
                          .map((l) => (
                            <li
                              key={l.label}
                              className="flex items-center justify-between gap-2 rounded-[4px] border border-border px-2.5 py-1.5"
                            >
                              <span className="min-w-0">
                                <span className="block truncate font-mono text-xs" title={l.label}>
                                  {l.label}
                                </span>
                                {!l.inUse && (
                                  <span className="block text-[10px] text-muted-foreground">
                                    {t("duplicates.settings.advanced.unused")}
                                  </span>
                                )}
                              </span>
                              <NumberInput
                                value={draft.labelWeights[l.label] ?? draft.defaultWeight}
                                min={0}
                                max={100}
                                clamp={clampWeight}
                                disabled={readOnly}
                                ariaLabel={l.label}
                                className="h-7 w-16"
                                onChange={(weight) =>
                                  change({ labelWeights: { ...draft.labelWeights, [l.label]: weight } })
                                }
                              />
                            </li>
                          ))}
                      </ul>
                    )}
                  </section>
                </CollapsibleContent>
              </Collapsible>

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
                <p className="mr-auto max-w-prose text-xs text-muted-foreground">
                  {t(
                    readOnly
                      ? "duplicates.settings.readOnly"
                      : off
                        ? "duplicates.settings.noteOff"
                        : "duplicates.settings.note",
                  )}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-[4px]"
                  disabled={readOnly || saving || !dirty}
                  onClick={() => setDraft(toDraft(config))}
                >
                  {t("duplicates.settings.reset")}
                </Button>
                <Button
                  type="button"
                  className="rounded-[4px]"
                  disabled={readOnly || saving || !dirty}
                  onClick={() => void save()}
                  data-testid="duplicate-save"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
                  {t(off ? "duplicates.settings.saveOff" : "duplicates.settings.save")}
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </>
  );
}

// ── What there is, and checking again ───────────────────────────────────────

interface DuplicateCheck {
  status: CorrelationStatusResponseDto | null;
  checking: boolean;
  /** Say "checking" until a check newer than now has finished. */
  follow: () => void;
}

function useDuplicateCheck(): DuplicateCheck {
  const [status, setStatus] = React.useState<CorrelationStatusResponseDto | null>(null);
  /** The check that was the latest when a new one was asked for. */
  const [waiting, setWaiting] = React.useState<{ last: number; since: number } | null>(null);
  const last = status?.lastCheckedAt ? new Date(status.lastCheckedAt).getTime() : 0;

  const read = React.useCallback(
    () =>
      api.correlation
        .correlationControllerStatus()
        .then(setStatus)
        // The switch and the settings still work without the numbers.
        .catch(() => undefined),
    [],
  );
  React.useEffect(() => void read(), [read]);

  React.useEffect(() => {
    if (!waiting) return;
    if (last > waiting.last) {
      setWaiting(null);
      return;
    }
    const id = setInterval(() => {
      if (Date.now() - waiting.since > POLL_LIMIT_MS) setWaiting(null);
      else void read();
    }, POLL_MS);
    return () => clearInterval(id);
  }, [last, read, waiting]);

  const follow = React.useCallback(() => setWaiting({ last, since: Date.now() }), [last]);
  return { status, checking: waiting !== null, follow };
}

function CheckStatus({ check, readOnly, off }: { check: DuplicateCheck; readOnly: boolean; off: boolean }) {
  const { t } = useTranslation();
  const [asking, setAsking] = React.useState(false);
  const { status, checking } = check;

  const run = async () => {
    setAsking(true);
    try {
      const { scheduled } = await api.correlation.correlationControllerRecomputeAll();
      if (scheduled) check.follow();
      else toast.error(t("duplicates.settings.checkFailed"));
    } catch (error) {
      toast.error(await extractApiErrorMessage(error, t("duplicates.settings.checkFailed")));
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2" data-testid="duplicate-status">
      {status && (
        <p className="text-xs text-muted-foreground tabular-nums">
          {[
            status.lastCheckedAt
              ? t("duplicates.settings.lastCheck", { when: formatDate(status.lastCheckedAt) })
              : t("duplicates.settings.neverChecked"),
            t("duplicates.settings.pairs", { count: status.pairs.toLocaleString() }),
            t("duplicates.settings.groups", { count: status.groups.toLocaleString() }),
          ].join(" · ")}
        </p>
      )}
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="ml-auto h-8 rounded-[4px]"
        disabled={readOnly || off || asking || checking}
        onClick={() => void run()}
        data-testid="duplicate-check"
      >
        <RefreshCw className={`h-3.5 w-3.5 ${checking ? "animate-spin" : ""}`} aria-hidden />
        {t(checking ? "duplicates.settings.checking" : "duplicates.settings.checkNow")}
      </Button>
    </div>
  );
}

// ── Values that never count ─────────────────────────────────────────────────

function IgnoreRules({
  rules,
  labels,
  readOnly,
  onChange,
}: {
  rules: ExclusionRuleDto[];
  labels: string[];
  readOnly: boolean;
  onChange: (rules: ExclusionRuleDto[]) => void;
}) {
  const { t } = useTranslation();
  const [mode, setMode] = React.useState<ExclusionRuleDto["mode"]>("value");
  const [label, setLabel] = React.useState("");
  const [value, setValue] = React.useState("");
  const listId = React.useId();
  const ready = mode === "label" ? label.trim() !== "" : value.trim() !== "";

  const add = (event: React.FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    onChange([
      ...rules,
      { mode, label: label.trim() || null, value: mode === "label" ? null : value.trim() },
    ]);
    setLabel("");
    setValue("");
  };

  const text = (r: ExclusionRuleDto) => {
    if (r.mode === "label") return r.label ?? "";
    const scope = r.label ? `${r.label}: ` : "";
    return r.mode === "regex" ? `${scope}/${r.value}/` : `${scope}${r.value}`;
  };

  return (
    <section className="space-y-2">
      <div className="space-y-1">
        <h3 className={HEADING}>{t("duplicates.settings.ignore.title")}</h3>
        <p className="max-w-prose text-xs text-muted-foreground">{t("duplicates.settings.ignore.hint")}</p>
      </div>
      {rules.length > 0 && (
        <ul className="max-h-64 divide-y divide-border overflow-y-auto rounded-[4px] border border-border">
          {rules.map((rule, index) => (
            <li key={rule.id ?? `new-${index}`} className="flex items-center gap-2 px-3 py-1.5">
              <Badge variant="outline" className="shrink-0 rounded-[4px] text-[10px]">
                {t(`duplicates.settings.ignore.${rule.mode}`)}
              </Badge>
              <span className="min-w-0 flex-1 truncate font-mono text-xs" title={text(rule)}>
                {text(rule)}
              </span>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-7 w-7 shrink-0"
                disabled={readOnly}
                aria-label={t("duplicates.settings.ignore.remove", { rule: text(rule) })}
                onClick={() => onChange(rules.filter((_, i) => i !== index))}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {!readOnly && (
        <form onSubmit={add} className="flex flex-wrap items-center gap-2" data-testid="duplicate-ignore">
          <Select value={mode} onValueChange={(v) => setMode(v as typeof mode)}>
            <SelectTrigger className="h-9 w-44 rounded-[4px]" aria-label={t("duplicates.settings.ignore.kind")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(["value", "regex", "label"] as const).map((m) => (
                <SelectItem key={m} value={m}>
                  {t(`duplicates.settings.ignore.${m}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {mode !== "label" && (
            <Input
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={mode === "regex" ? "^(null|n/a)$" : "null"}
              aria-label={t(`duplicates.settings.ignore.${mode}`)}
              className="h-9 min-w-40 flex-1 rounded-[4px] font-mono text-xs"
            />
          )}
          <Input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            list={listId}
            placeholder={t(mode === "label" ? "duplicates.settings.ignore.whichLabel" : "duplicates.settings.ignore.anyLabel")}
            aria-label={t("duplicates.settings.ignore.label")}
            className={`h-9 rounded-[4px] font-mono text-xs ${mode === "label" ? "min-w-40 flex-1" : "w-48"}`}
          />
          <datalist id={listId}>
            {labels.map((l) => (
              <option key={l} value={l} />
            ))}
          </datalist>
          <Button type="submit" variant="outline" className="h-9 rounded-[4px]" disabled={!ready}>
            <Plus className="h-3.5 w-3.5" aria-hidden />
            {t("duplicates.settings.ignore.add")}
          </Button>
        </form>
      )}
    </section>
  );
}

// ── Fields ──────────────────────────────────────────────────────────────────

function Threshold({
  id,
  label,
  hint,
  value,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  value: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <div className="space-y-2" data-testid={id}>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-sm font-medium">
          <Gauge className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
          {label}
        </span>
        <span className="font-mono text-sm tabular-nums">{Math.round(value * 100)}%</span>
      </div>
      <Slider
        min={0}
        max={1}
        step={0.05}
        value={[value]}
        disabled={disabled}
        aria-label={label}
        onValueChange={(v) => onChange(v[0] ?? value)}
      />
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

function NumberRow({
  id,
  label,
  hint,
  ...input
}: { id: string; label: string; hint: string } & Omit<React.ComponentProps<typeof NumberInput>, "ariaLabel">) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="space-y-0.5">
        <Label htmlFor={id} className="text-sm">
          {label}
        </Label>
        <p className="max-w-prose text-xs text-muted-foreground">{hint}</p>
      </div>
      <NumberInput id={id} className="h-9 w-24" {...input} />
    </div>
  );
}

/** A whole number, held to its range when left, so it can be typed freely. */
function NumberInput({
  id,
  value,
  min,
  max,
  clamp,
  disabled,
  ariaLabel,
  className,
  onChange,
}: {
  id?: string;
  value: number;
  min: number;
  max: number;
  clamp: (value: number) => number;
  disabled: boolean;
  ariaLabel?: string;
  className?: string;
  onChange: (value: number) => void;
}) {
  const [typed, setTyped] = React.useState<string | null>(null);
  return (
    <Input
      id={id}
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      disabled={disabled}
      aria-label={ariaLabel}
      className={`shrink-0 rounded-[4px] text-right font-mono tabular-nums ${className ?? ""}`}
      value={typed ?? String(value)}
      onChange={(e) => {
        setTyped(e.target.value);
        // Up to date while typing, so Save never waits for the field to be left.
        if (e.target.value.trim() !== "") onChange(clamp(Number(e.target.value)));
      }}
      onBlur={() => setTyped(null)}
    />
  );
}
