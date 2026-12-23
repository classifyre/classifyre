"use client";

import Link from "next/link";
import { KeyRound } from "lucide-react";
import { Button } from "@workspace/ui/components";
import { PanelCard } from "@/components/panel-card";
import { useSignedIn } from "@/hooks/use-tenant";
import { useTranslation } from "@/hooks/use-translation";
import { useNsPath } from "@/lib/ns-path";
import type { DataProductDto } from "@/lib/data-products";

/** On a port's Governance: access belongs to the product, and leads there. */
export function AccessOnProductNote({
  product,
  onOpenAccess,
}: {
  product: Pick<DataProductDto, "id" | "name">;
  /** Already on the product's page: switch the tab instead of loading it. */
  onOpenAccess?: () => void;
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  // Visitors do not see who has access, so there is no tab to lead to.
  const signedIn = useSignedIn();
  const label = t("dataProducts.access.openTab");
  return (
    <PanelCard
      className="flex flex-wrap items-center justify-between gap-3"
      data-testid="port-access-on-product"
    >
      <p className="flex min-w-0 items-start gap-2 text-sm">
        <KeyRound className="mt-0.5 size-4 shrink-0" aria-hidden />
        {t("dataProducts.access.onProduct", { name: product.name })}
      </p>
      {!signedIn ? null : onOpenAccess ? (
        <Button size="sm" variant="outline" onClick={onOpenAccess}>
          {label}
        </Button>
      ) : (
        <Button size="sm" variant="outline" asChild>
          <Link href={href(`/data-products/${product.id}?tab=access`)}>
            {label}
          </Link>
        </Button>
      )}
    </PanelCard>
  );
}
