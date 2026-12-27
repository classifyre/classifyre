"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";
import { StewardPicker } from "@/components/governance/steward-picker";
import type { TranslationKey } from "@/i18n";
import {
  listSchemes,
  saveTerm,
  semanticErrorMessage,
  type EntityType,
  type ModelKind,
  type Scheme,
  type Term,
  type TermKind,
} from "@/lib/semantic-api";
import { BASE_TYPES, type GlossaryBaseType } from "@/lib/glossary-model";
import { splitList } from "./glossary-ui";
import {
  useBaseTypeName,
  useModel,
  ValuePicker,
  type PickedValue,
} from "./model/model-words";

const ENTITY_TYPES: EntityType[] = [
  "PERSON",
  "ORGANIZATION",
  "LOCATION",
  "REFERENCE",
  "TERM",
  "OTHER",
];

const NO_SCHEME = "__none__";
const FROM_BROADER = "__broader__";
/** A concept is a word, unless it is one of these two. */
const MODEL_KINDS = ["WORD", "OBJECT", "VALUE"] as const;

type FormState = {
  kind: TermKind;
  term: string;
  key: string;
  definition: string;
  schemeId: string;
  aliases: string;
  codes: string;
  hiddenAliases: string;
  entityType: EntityType;
  steward: string;
  notes: string;
  modelKind: ModelKind | null;
  valueBase: GlossaryBaseType | null;
  /** What tells one business object from another, when it has nothing yet. */
  identityLabel: string;
  identityValue: PickedValue | null;
};

function formOf(
  term: Term | null,
  kind: TermKind,
  schemeId?: string | null,
  modelKind: ModelKind | null = null,
): FormState {
  return {
    kind: term?.kind ?? kind,
    term: term?.term ?? "",
    key: term?.key ?? "",
    definition: term?.definition ?? "",
    schemeId: term?.schemeId ?? schemeId ?? NO_SCHEME,
    aliases: (term?.aliases ?? []).join(", "),
    codes: (term?.codes ?? []).join(", "),
    hiddenAliases: (term?.hiddenAliases ?? []).join(", "),
    entityType: term?.entityType ?? (kind === "CONCEPT" ? "TERM" : "ORGANIZATION"),
    steward: term?.steward ?? "",
    notes: term?.notes ?? "",
    modelKind: term ? (term.modelKind ?? null) : modelKind,
    valueBase: term?.valueBase ?? null,
    identityLabel: "",
    identityValue: null,
  };
}

/**
 * Add or edit a term (SL1 R8): concepts get a definition, a scheme, codes and
 * hidden aliases; entities get an entity type. Single letters go to hidden
 * aliases — they would otherwise match every document.
 */
export function TermEditorDialog({
  open,
  onOpenChange,
  term,
  defaultKind = "CONCEPT",
  defaultSchemeId = null,
  defaultModelKind = null,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  term: Term | null;
  defaultKind?: TermKind;
  /** The scheme a new concept starts in (the map's frame it was added from). */
  defaultSchemeId?: string | null;
  defaultModelKind?: ModelKind | null;
  onSaved: (term: Term) => void;
}) {
  const { t } = useTranslation();
  const [form, setForm] = React.useState<FormState>(() =>
    formOf(term, defaultKind, defaultSchemeId, defaultModelKind),
  );
  const [schemes, setSchemes] = React.useState<Scheme[]>([]);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setForm(formOf(term, defaultKind, defaultSchemeId, defaultModelKind));
    setError(null);
    listSchemes()
      .then(setSchemes)
      .catch(() => setSchemes([]));
  }, [open, term, defaultKind, defaultSchemeId, defaultModelKind]);

  const typeName = useBaseTypeName();
  // A business object that has its properties already gets more of them on its page.
  const asksIdentity =
    form.kind === "CONCEPT" &&
    form.modelKind === "OBJECT" &&
    term?.modelKind !== "OBJECT";
  const model = useModel(open && asksIdentity);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((previous) => ({ ...previous, [key]: value }));

  const singleLetterAliases = splitList(form.aliases).filter(
    (alias) => alias.length === 1,
  );

  async function save() {
    if (!form.term.trim()) {
      setError(t("glossary.termRequired"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await saveTerm({
        id: term?.id,
        term: form.term.trim(),
        kind: form.kind,
        key: term && form.key.trim() !== term.key ? form.key.trim() : undefined,
        definition: form.definition.trim() || null,
        schemeId:
          form.kind === "CONCEPT" && form.schemeId !== NO_SCHEME
            ? form.schemeId
            : null,
        aliases: splitList(form.aliases),
        codes: splitList(form.codes),
        hiddenAliases: splitList(form.hiddenAliases),
        entityType: form.entityType,
        steward: form.steward.trim() || null,
        notes: form.notes.trim() || null,
        ...(form.kind === "CONCEPT"
          ? {
              modelKind: form.modelKind,
              valueBase: form.modelKind === "VALUE" ? form.valueBase : null,
            }
          : {}),
        ...(asksIdentity && form.identityValue
          ? {
              properties: [
                {
                  label:
                    form.identityLabel.trim() ||
                    (form.identityValue.term?.term ??
                      t("glossary.editor.identityPlaceholder")),
                  valueTerm: form.identityValue.term?.key ?? null,
                  baseType: form.identityValue.baseType,
                  identifies: true,
                },
              ],
            }
          : {}),
      });
      onSaved(saved);
      onOpenChange(false);
    } catch (saveError) {
      setError(semanticErrorMessage(saveError, t("glossary.saveFailed")));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {term ? t("glossary.editTerm") : t("glossary.addTerm")}
          </DialogTitle>
          <DialogDescription>
            {form.kind === "CONCEPT"
              ? t("glossary.editor.conceptHint")
              : t("glossary.editor.entityHint")}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1">
          <div className="grid grid-cols-2 gap-2" role="radiogroup">
            {(["CONCEPT", "ENTITY"] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                role="radio"
                aria-checked={form.kind === kind}
                onClick={() => set("kind", kind)}
                className={
                  form.kind === kind
                    ? "rounded-[4px] border-2 border-accent bg-accent/10 px-3 py-2 text-left"
                    : "rounded-[4px] border-2 border-border px-3 py-2 text-left hover:bg-muted"
                }
              >
                <div className="text-sm font-semibold">
                  {t(`glossary.kinds.${kind}` as TranslationKey)}
                </div>
                <div className="text-xs text-muted-foreground">
                  {t(`glossary.editor.kindHelp.${kind}` as TranslationKey)}
                </div>
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="term-name">{t("glossary.form.termLabel")}</Label>
            <Input
              id="term-name"
              value={form.term}
              autoFocus
              onChange={(event) => set("term", event.target.value)}
              placeholder={
                form.kind === "CONCEPT"
                  ? t("glossary.editor.conceptPlaceholder")
                  : t("glossary.form.termPlaceholder")
              }
            />
          </div>

          {term && (
            <div className="space-y-1.5">
              <Label htmlFor="term-key">{t("glossary.editor.keyLabel")}</Label>
              <Input
                id="term-key"
                value={form.key}
                onChange={(event) => set("key", event.target.value)}
                className="font-mono"
              />
              <p className="text-xs text-muted-foreground">
                {t("glossary.editor.keyHelp")}
              </p>
            </div>
          )}

          {form.kind === "CONCEPT" ? (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="term-definition">
                  {t("glossary.editor.definitionLabel")}
                </Label>
                <Textarea
                  id="term-definition"
                  value={form.definition}
                  rows={3}
                  onChange={(event) => set("definition", event.target.value)}
                  placeholder={t("glossary.editor.definitionPlaceholder")}
                />
              </div>
              <div className="space-y-1.5">
                <Label id="term-model-kind">
                  {t("glossary.editor.modelKindLabel")}
                </Label>
                <div
                  className="grid gap-2 sm:grid-cols-3"
                  role="radiogroup"
                  aria-labelledby="term-model-kind"
                >
                  {MODEL_KINDS.map((kind) => {
                    const on = (form.modelKind ?? "WORD") === kind;
                    return (
                      <button
                        key={kind}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() =>
                          set("modelKind", kind === "WORD" ? null : kind)
                        }
                        className={
                          on
                            ? "rounded-[4px] border-2 border-accent bg-accent/10 px-3 py-2 text-left"
                            : "rounded-[4px] border-2 border-border px-3 py-2 text-left hover:bg-muted"
                        }
                        data-testid={`term-model-${kind}`}
                      >
                        <div className="text-sm font-semibold">
                          {t(`glossary.modelKinds.${kind}` as TranslationKey)}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {t(
                            `glossary.editor.modelKindHelp.${kind}` as TranslationKey,
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
              {form.modelKind === "VALUE" && (
                <div className="space-y-1.5">
                  <Label htmlFor="term-value-base">
                    {t("glossary.editor.valueBaseLabel")}
                  </Label>
                  <Select
                    value={form.valueBase ?? FROM_BROADER}
                    onValueChange={(value) =>
                      set(
                        "valueBase",
                        value === FROM_BROADER
                          ? null
                          : (value as GlossaryBaseType),
                      )
                    }
                  >
                    <SelectTrigger
                      id="term-value-base"
                      className="w-full rounded-[4px] border-2 border-border"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={FROM_BROADER}>
                        {t("glossary.editor.valueBaseBroader")}
                      </SelectItem>
                      {BASE_TYPES.map((type) => (
                        <SelectItem key={type} value={type}>
                          {typeName(type)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              {asksIdentity && (
                <fieldset
                  className="space-y-1.5 rounded-[4px] border-2 border-border p-3"
                  data-testid="term-identity"
                >
                  <legend className="px-1 text-sm font-medium">
                    {t("glossary.editor.identityLabel")}
                  </legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input
                      value={form.identityLabel}
                      maxLength={120}
                      onChange={(event) =>
                        set("identityLabel", event.target.value)
                      }
                      placeholder={t("glossary.editor.identityPlaceholder")}
                      aria-label={t("glossary.property.label")}
                    />
                    <ValuePicker
                      value={form.identityValue}
                      model={model}
                      onChange={(value) => set("identityValue", value)}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t("glossary.editor.identityHelp")}
                  </p>
                </fieldset>
              )}
              <div className="space-y-1.5">
                <Label>{t("glossary.editor.schemeLabel")}</Label>
                <Select
                  value={form.schemeId}
                  onValueChange={(value) => set("schemeId", value)}
                >
                  <SelectTrigger className="w-full rounded-[4px] border-2 border-border">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_SCHEME}>
                      {t("glossary.editor.noScheme")}
                    </SelectItem>
                    {schemes.map((scheme) => (
                      <SelectItem key={scheme.id} value={scheme.id}>
                        {scheme.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </>
          ) : (
            <div className="space-y-1.5">
              <Label>{t("glossary.form.entityTypeLabel")}</Label>
              <Select
                value={form.entityType}
                onValueChange={(value) => set("entityType", value as EntityType)}
              >
                <SelectTrigger className="w-full rounded-[4px] border-2 border-border">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ENTITY_TYPES.map((type) => (
                    <SelectItem key={type} value={type}>
                      {t(`glossary.entityTypes.${type}` as TranslationKey)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="term-aliases">{t("glossary.form.aliasesLabel")}</Label>
            <Input
              id="term-aliases"
              value={form.aliases}
              onChange={(event) => set("aliases", event.target.value)}
              placeholder={t("glossary.form.aliasesPlaceholder")}
            />
            {singleLetterAliases.length > 0 ? (
              <p className="text-xs text-amber-700 dark:text-amber-400">
                {t("glossary.editor.singleLetterWarning", {
                  letters: singleLetterAliases.join(", "),
                })}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                {t("glossary.form.aliasesHelp")}
              </p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="term-codes">{t("glossary.editor.codesLabel")}</Label>
              <Input
                id="term-codes"
                value={form.codes}
                onChange={(event) => set("codes", event.target.value)}
                placeholder="GES, AG"
                className="font-mono"
              />
              <p className="text-xs text-muted-foreground">
                {t("glossary.editor.codesHelp")}
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="term-hidden">
                {t("glossary.editor.hiddenAliasesLabel")}
              </Label>
              <Input
                id="term-hidden"
                value={form.hiddenAliases}
                onChange={(event) => set("hiddenAliases", event.target.value)}
                placeholder="E"
              />
              <p className="text-xs text-muted-foreground">
                {t("glossary.editor.hiddenAliasesHelp")}
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="term-steward">
                {t("glossary.editor.stewardLabel")}
              </Label>
              <StewardPicker
                id="term-steward"
                value={form.steward}
                onChange={(ref) => set("steward", ref)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="term-notes">{t("glossary.form.notesLabel")}</Label>
            <Textarea
              id="term-notes"
              value={form.notes}
              rows={2}
              onChange={(event) => set("notes", event.target.value)}
              placeholder={t("glossary.form.notesPlaceholder")}
            />
          </div>

          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            {t("common.cancel")}
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {saving ? t("glossary.saving") : t("glossary.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
