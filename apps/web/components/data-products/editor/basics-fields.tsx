"use client";

import { Input, Label, Textarea } from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";
import type {
  DataProductGlossaryTermDto,
  DataProductOptionsDto,
} from "@/lib/data-products";
import { DomainPicker } from "../domain-picker";
import { GlossaryTermsPicker } from "../glossary-terms-picker";

/** What a Data Product is called and which domains it belongs to. */
export function NameAndDomains({
  name,
  onNameChange,
  domains,
  onDomainsChange,
  options,
  disabled = false,
}: {
  name: string;
  onNameChange: (name: string) => void;
  domains: DataProductGlossaryTermDto[];
  onDomainsChange: (domains: DataProductGlossaryTermDto[]) => void;
  options: DataProductOptionsDto | null | undefined;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label htmlFor="dp-name">{t("dataProducts.fields.name")} *</Label>
        <Input
          id="dp-name"
          data-testid="dp-name"
          value={name}
          disabled={disabled}
          placeholder={t("dataProducts.publish.namePlaceholder")}
          onChange={(e) => onNameChange(e.target.value)}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="dp-domain">{t("dataProducts.fields.domains")} *</Label>
        <DomainPicker
          id="dp-domain"
          value={domains}
          onChange={onDomainsChange}
          domains={options?.domains ?? []}
          canCreate={Boolean(options?.canCreateDomain)}
          disabled={disabled}
        />
        <p className="text-[11px] text-muted-foreground">
          {t("dataProducts.domains.hint")}
        </p>
      </div>
    </div>
  );
}

export function DescriptionField({
  value,
  onChange,
  hint,
  disabled = false,
}: {
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-1.5">
      <Label htmlFor="dp-description">
        {t("dataProducts.fields.description")}
      </Label>
      <Textarea
        id="dp-description"
        data-testid="dp-description"
        rows={3}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t("dataProducts.publish.descriptionPlaceholder")}
      />
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** The address people read it at. */
export function SqlAddress({ sqlName }: { sqlName: string }) {
  const { t } = useTranslation();
  return (
    <div className="rounded-[4px] border-2 border-border bg-muted/40 px-3 py-2">
      <p className="text-[11px] text-muted-foreground">
        {t("dataProducts.publish.sqlAddressLabel")}
      </p>
      <code
        className="mt-0.5 block break-all font-mono text-sm font-semibold"
        data-testid="dp-sql-preview"
      >
        {sqlName}
      </code>
    </div>
  );
}

/** Glossary concepts and entities this Data Product is about. */
export function GlossaryTermsField({
  value,
  onChange,
  disabled = false,
}: {
  value: DataProductGlossaryTermDto[];
  onChange: (next: DataProductGlossaryTermDto[]) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-1.5">
      <Label htmlFor="dp-glossary-terms">
        {t("dataProducts.fields.glossaryTerms")}
      </Label>
      <GlossaryTermsPicker
        id="dp-glossary-terms"
        value={value}
        onChange={onChange}
        disabled={disabled}
      />
      <p className="text-[11px] text-muted-foreground">
        {t("dataProducts.glossaryTerms.hint")}
      </p>
    </div>
  );
}
