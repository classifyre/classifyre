"use client";

import {
  Badge,
  MultiSelect,
  MultiSelectContent,
  MultiSelectGroup,
  MultiSelectItem,
  MultiSelectTrigger,
  MultiSelectValue,
  Spinner,
} from "@workspace/ui/components";
import { Database, Package, Table2 } from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";
import type { DataConnectionReachableSourceDto } from "@/lib/sql-connections";
import { useDataProducts } from "@/lib/data-products";
import { DataProductSunsetPill } from "@/components/data-products/data-product-badges";

/**
 * What a SQL connection is for (DQ §5.7): whole sources, individual tables,
 * or entire Data Products (`data_product:<id>`) that are open to SQL
 * connections.
 */
export function ScopePicker({
  sources,
  value,
  onChange,
}: {
  sources: DataConnectionReachableSourceDto[] | null;
  value: string[];
  onChange: (value: string[]) => void;
}) {
  const { t } = useTranslation();
  const { data: products } = useDataProducts();
  const openProducts = products.filter((p) => p.sqlGatewayOpen && p.canQuery);
  if (!sources) {
    return (
      <div className="flex h-9 items-center">
        <Spinner />
      </div>
    );
  }
  if (sources.length === 0 && openProducts.length === 0) {
    return (
      <p className="rounded-[4px] border border-dashed px-3 py-2 text-xs text-muted-foreground">
        {t("sqlConnections.nothingOpen")}
      </p>
    );
  }
  return (
    <MultiSelect values={value} onValuesChange={onChange}>
      <MultiSelectTrigger className="w-full rounded-[4px] border-2 border-border">
        <MultiSelectValue placeholder={t("sqlConnections.scopePlaceholder")} />
      </MultiSelectTrigger>
      <MultiSelectContent
        search={{
          placeholder: t("sqlConnections.scopeSearch"),
          emptyMessage: t("sqlConnections.scopeEmpty"),
        }}
      >
        {openProducts.length > 0 && (
          <MultiSelectGroup heading={t("dataProducts.storefront.title")}>
            {openProducts.map((product) => (
              <MultiSelectItem
                key={product.id}
                value={`data_product:${product.id}`}
                badgeLabel={`products.${product.slug}`}
                keywords={[product.name, product.slug, ...product.domains.map((d) => d.term)]}
              >
                <Package className="mr-1.5 h-3.5 w-3.5 text-muted-foreground" />
                <span>{product.name}</span>
                <DataProductSunsetPill sunset={product.sunset} />
                <Badge variant="outline" className="ml-auto font-mono text-[10px]">
                  products.{product.slug}
                </Badge>
              </MultiSelectItem>
            ))}
          </MultiSelectGroup>
        )}
        {sources.map((source) => (
          <MultiSelectGroup key={source.id} heading={source.name}>
            {source.open && (
              <MultiSelectItem
                value={`source:${source.id}`}
                badgeLabel={source.sqlName}
                keywords={[source.name, source.sqlName]}
              >
                <Database className="mr-1.5 h-3.5 w-3.5 text-muted-foreground" />
                {t("sqlConnections.wholeSource", { name: source.name })}
                <Badge variant="outline" className="ml-auto font-normal">
                  {source.tables.length}
                </Badge>
              </MultiSelectItem>
            )}
            {source.tables.map((table) => (
              <MultiSelectItem
                key={table.id}
                value={`asset:${table.id}`}
                badgeLabel={table.sqlName}
                keywords={[table.name, table.sqlName]}
              >
                <Table2 className="mr-1.5 h-3.5 w-3.5 text-muted-foreground" />
                <span className="font-mono text-xs">{table.sqlName}</span>
              </MultiSelectItem>
            ))}
          </MultiSelectGroup>
        ))}
      </MultiSelectContent>
    </MultiSelect>
  );
}
