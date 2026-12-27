"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Checkbox,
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
import type { TranslationKey } from "@/i18n";
import {
  createProperty,
  isPlainReading,
  MULTIPLICITIES,
  readingOf,
  updateProperty,
  verbOf,
  type GlossaryMultiplicity,
  type GlossaryPropertyDto,
} from "@/lib/glossary-model";
import { semanticErrorMessage } from "@/lib/semantic-api";
import { useModel, ValuePicker, type PickedValue } from "./model-words";

export interface PropertyDraft {
  object: { key: string; term: string };
  /** The property to change; a new one without. */
  property?: GlossaryPropertyDto;
  /** What a new one holds, when it was drawn or made from a relation. */
  value?: { key: string; term: string };
  verb?: string;
  /** An own verb that becomes this property. */
  relationId?: string;
}

interface Form {
  label: string;
  name: string;
  value: PickedValue | null;
  /** The words between the names, or the whole sentence of an imported one. */
  reads: string;
  multiplicity: GlossaryMultiplicity;
  identifies: boolean;
  required: boolean;
  description: string;
}

const formOf = ({ property, value, verb }: PropertyDraft): Form => ({
  label: property?.label ?? "",
  name: property?.name ?? "",
  value: property
    ? { term: property.valueTerm, baseType: property.baseType }
    : value
      ? { term: value, baseType: null }
      : null,
  reads: isPlainReading(property?.reading)
    ? (verbOf(property?.reading) ?? verb ?? "")
    : (property?.reading ?? ""),
  multiplicity: property?.multiplicity ?? "ONE",
  identifies: property?.identifies ?? false,
  required: property?.required ?? false,
  description: property?.description ?? "",
});

/** Add or change one property of a business object. */
export function PropertyDialog({
  draft,
  onClose,
  onSaved,
}: {
  /** null keeps it closed. */
  draft: PropertyDraft | null;
  onClose: () => void;
  onSaved: (property: GlossaryPropertyDto) => void;
}) {
  // Opened from many places, so there is no one trigger to go back to.
  const opener = React.useRef<Element | null>(null);
  return (
    <Dialog open={!!draft} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto sm:max-w-lg"
        onOpenAutoFocus={() => {
          opener.current = document.activeElement;
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (opener.current instanceof HTMLElement) opener.current.focus();
        }}
      >
        {draft && (
          <PropertyForm
            // Another draft starts from its own values.
            key={`${draft.object.key}:${draft.property?.id ?? draft.relationId ?? draft.value?.key ?? ""}`}
            draft={draft}
            onClose={onClose}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function PropertyForm({
  draft,
  onClose,
  onSaved,
}: {
  draft: PropertyDraft;
  onClose: () => void;
  onSaved: (property: GlossaryPropertyDto) => void;
}) {
  const { t } = useTranslation();
  const model = useModel(true);
  const { object, property } = draft;
  const [form, setForm] = React.useState<Form>(() => formOf(draft));
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const plain = isPlainReading(property?.reading);
  const set = <K extends keyof Form>(key: K, value: Form[K]) =>
    setForm((now) => ({ ...now, [key]: value }));

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const body = {
        label: form.label.trim(),
        ...(property && form.name.trim() !== property.name
          ? { name: form.name.trim() }
          : {}),
        valueTerm: form.value?.term?.key ?? null,
        baseType: form.value?.baseType ?? null,
        reading: plain ? readingOf(form.reads) : form.reads.trim() || null,
        multiplicity: form.multiplicity,
        identifies: form.identifies,
        required: form.identifies || form.required,
        description: form.description.trim() || null,
      };
      const saved = property
        ? await updateProperty(object.key, property.id, body)
        : await createProperty(object.key, {
            ...body,
            ...(draft.relationId ? { relationId: draft.relationId } : {}),
          });
      toast.success(t("glossary.property.saved"));
      onSaved(saved);
      onClose();
    } catch (cause) {
      setError(semanticErrorMessage(cause, t("glossary.actionFailed")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {property ? t("glossary.property.edit") : t("glossary.property.add")}
        </DialogTitle>
        <DialogDescription>
          {t("glossary.property.hint", { object: object.term })}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-4 py-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="property-label">
              {t("glossary.property.label")}
            </Label>
            <Input
              id="property-label"
              value={form.label}
              maxLength={120}
              onChange={(event) => set("label", event.target.value)}
              placeholder={t("glossary.property.labelPlaceholder")}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="property-value">
              {t("glossary.property.holds")}
            </Label>
            <ValuePicker
              id="property-value"
              value={form.value}
              model={model}
              onChange={(value) => set("value", value)}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="property-reads">
            {t("glossary.property.readsAs")}
          </Label>
          {plain ? (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="max-w-full truncate">{object.term}</span>
              <Input
                id="property-reads"
                value={form.reads}
                maxLength={120}
                onChange={(event) => set("reads", event.target.value)}
                placeholder={t("glossary.property.has")}
                className="h-9 min-w-32 flex-1"
              />
              <span className="max-w-full truncate">
                {form.value?.term?.term ??
                  (form.label.trim() || t("glossary.property.label"))}
              </span>
            </div>
          ) : (
            <Input
              id="property-reads"
              value={form.reads}
              maxLength={200}
              onChange={(event) => set("reads", event.target.value)}
              className="font-mono text-xs"
            />
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="property-many">
            {t("glossary.property.howMany")}
          </Label>
          <Select
            value={form.multiplicity}
            onValueChange={(value) =>
              set("multiplicity", value as GlossaryMultiplicity)
            }
          >
            <SelectTrigger
              id="property-many"
              className="w-full rounded-[4px] border-2 border-border"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MULTIPLICITIES.map((value) => (
                <SelectItem key={value} value={value}>
                  {t(`glossary.multiplicities.${value}` as TranslationKey)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <label className="flex items-start gap-2 text-sm">
            <Checkbox
              className="mt-0.5"
              checked={form.identifies}
              onCheckedChange={(on) => set("identifies", on === true)}
              data-testid="property-identifies"
            />
            {t("glossary.property.identifies", { object: object.term })}
          </label>
          <label className="flex items-start gap-2 text-sm">
            <Checkbox
              className="mt-0.5"
              checked={form.identifies || form.required}
              disabled={form.identifies}
              onCheckedChange={(on) => set("required", on === true)}
            />
            {t("glossary.property.required")}
          </label>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="property-description">
            {t("glossary.property.description")}
          </Label>
          <Textarea
            id="property-description"
            rows={2}
            maxLength={2000}
            value={form.description}
            onChange={(event) => set("description", event.target.value)}
          />
        </div>

        {property && (
          <div className="space-y-1.5">
            <Label htmlFor="property-name">{t("glossary.property.name")}</Label>
            <Input
              id="property-name"
              value={form.name}
              maxLength={63}
              onChange={(event) => set("name", event.target.value)}
              className="font-mono"
            />
            <p className="text-xs text-muted-foreground">
              {t("glossary.property.nameHelp")}
            </p>
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={onClose}
        >
          {t("common.cancel")}
        </Button>
        <Button
          type="submit"
          disabled={busy || !form.label.trim() || !form.value}
          data-testid="property-save"
        >
          {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {t("glossary.save")}
        </Button>
      </DialogFooter>
    </form>
  );
}
