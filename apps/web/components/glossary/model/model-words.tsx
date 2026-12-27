"use client";

import * as React from "react";
import { Badge, Button, ToneBadge } from "@workspace/ui/components";
import { ChevronsUpDown } from "lucide-react";
import Link from "next/link";
import {
  OptionPicker,
  type PickerOption,
} from "@/components/data-products/metrics/column-picker";
import { TermLink } from "@/components/glossary/glossary-ui";
import { useTranslation } from "@/hooks/use-translation";
import type { TranslationKey } from "@/i18n";
import {
  BASE_TYPES,
  getModel,
  type GlossaryBaseType,
  type GlossaryModelDto,
  type GlossaryPropertyDto,
  type HeldObjectDto,
} from "@/lib/glossary-model";
import { useNsPath } from "@/lib/ns-path";
import type { ModelKind } from "@/lib/semantic-api";

/** "Business object" or "Value type"; an ordinary word has no badge. */
export function ModelKindBadge({ kind }: { kind?: ModelKind | null }) {
  const { t } = useTranslation();
  return kind ? (
    <Badge variant="outline" className="rounded-[4px] text-[10px]">
      {t(`glossary.modelKinds.${kind}` as TranslationKey)}
    </Badge>
  ) : null;
}

export function useBaseTypeName(): (type: GlossaryBaseType) => string {
  const { t } = useTranslation();
  return React.useCallback(
    (type) => t(`glossary.baseTypes.${type}` as TranslationKey),
    [t],
  );
}

/** What a property holds: a term to open, or a plain type. */
export function PropertyValue({ property }: { property: GlossaryPropertyDto }) {
  const typeName = useBaseTypeName();
  if (property.valueTerm) {
    return (
      <TermLink termKey={property.valueTerm.key} className="font-normal">
        {property.valueTerm.term}
      </TermLink>
    );
  }
  return property.baseType ? <>{typeName(property.baseType)}</> : null;
}

/** A proposal is a property that waits for a yes. */
export function PropertyStatus({
  status,
}: {
  status: GlossaryPropertyDto["status"];
}) {
  const { t } = useTranslation();
  return status === "DRAFT" ? (
    <ToneBadge tone="changed">{t("glossary.model.proposed")}</ToneBadge>
  ) : (
    <ToneBadge tone="active">{t("glossary.statuses.APPROVED")}</ToneBadge>
  );
}

/** Orders › Customers, with the columns when there is room. */
export function HeldBy({
  held,
  columns = false,
}: {
  held: readonly HeldObjectDto[];
  columns?: boolean;
}) {
  const nsPath = useNsPath();
  return (
    <ul className="space-y-1.5 text-sm" data-testid="held-by">
      {held.map((one) => (
        <li key={one.table.id} className="[overflow-wrap:anywhere]">
          <Link
            href={nsPath(`/data-products/${one.product.id}?tab=metrics`)}
            className="font-semibold underline-offset-2 hover:underline"
          >
            {one.product.name} › {one.table.label}
          </Link>
          {columns && one.properties.length > 0 && (
            <span className="block text-xs text-muted-foreground">
              {one.properties
                .map((property) => `${property.label} → ${property.column}`)
                .join(" · ")}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** All business objects and value types, for the pickers; loaded when needed. */
export function useModel(wanted: boolean): GlossaryModelDto | null {
  const [model, setModel] = React.useState<GlossaryModelDto | null>(null);
  React.useEffect(() => {
    if (!wanted) return;
    let alive = true;
    getModel()
      .then((found) => alive && setModel(found))
      // The plain types can still be picked.
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [wanted]);
  return model;
}

/** What a property holds: a term by its key, or a plain type. */
export interface PickedValue {
  term: { key: string; term: string } | null;
  baseType: GlossaryBaseType | null;
}

/** Searches plain types, value types and business objects. */
export function ValuePicker({
  id,
  value,
  model,
  onChange,
}: {
  id?: string;
  value: PickedValue | null;
  model: GlossaryModelDto | null;
  onChange: (value: PickedValue) => void;
}) {
  const { t } = useTranslation();
  const typeName = useBaseTypeName();
  const terms = [
    ...(model?.valueTypes ?? []).map((term) => ({
      term,
      group: t("glossary.model.valueTypes"),
    })),
    ...(model?.objects ?? []).map((term) => ({
      term,
      group: t("glossary.model.objects"),
    })),
  ];
  const options: PickerOption[] = [
    ...BASE_TYPES.map((type) => ({
      value: `type:${type}`,
      label: typeName(type),
      group: t("glossary.model.plainTypes"),
    })),
    ...terms.map(({ term, group }) => ({
      value: `term:${term.key}`,
      label: term.term,
      group,
    })),
  ];
  const pick = (picked: string) => {
    if (picked.startsWith("type:")) {
      onChange({ term: null, baseType: picked.slice(5) as GlossaryBaseType });
      return;
    }
    const found = terms.find(({ term }) => `term:${term.key}` === picked);
    if (found) {
      const { key, term } = found.term;
      onChange({ term: { key, term }, baseType: null });
    }
  };
  return (
    <OptionPicker
      options={options}
      onPick={pick}
      searchLabel={t("glossary.model.searchValue")}
    >
      <Button
        id={id}
        type="button"
        variant="outline"
        className="h-9 w-full justify-between rounded-[4px] border-2 border-border font-normal"
        data-testid="property-value"
      >
        <span className="truncate">
          {value?.term?.term ??
            (value?.baseType ? (
              typeName(value.baseType)
            ) : (
              <span className="text-muted-foreground">
                {t("glossary.model.chooseValue")}
              </span>
            ))}
        </span>
        <ChevronsUpDown className="size-4 text-muted-foreground" aria-hidden />
      </Button>
    </OptionPicker>
  );
}
