"use client";

import Link from "next/link";
import { CardFootnote, FootnoteDot, PanelCard } from "@/components/panel-card";
import { useTranslation } from "@/hooks/use-translation";
import { isServedProduct, useDataProducts } from "@/lib/data-products";
import { useNsPath } from "@/lib/ns-path";

const HERO = { fontFamily: "var(--font-hero)" };

/**
 * The Data Products of the workspace: how many people can read, and how they
 * are doing. Always dark — the one panel about what leaves the workspace.
 * Every number opens the list behind it.
 */
export function DataProductsCard({ className }: { className?: string }) {
  const { t } = useTranslation();
  const href = useNsPath();
  const { data: products, loading, error } = useDataProducts();
  const unknown = Boolean(error) || (loading && products.length === 0);

  const served = products.filter(isServedProduct);
  const healthy = served.filter((p) => p.healthStatus === "healthy").length;
  const certified = served.filter((p) => p.badge === "certified").length;
  const count = (status: string) =>
    products.filter((p) => p.lifecycleStatus === status).length;
  const drafts = count("draft");
  const proposed = count("proposed");
  const show = (value: number) => (unknown ? "—" : value.toLocaleString());

  const number = (
    value: number,
    label: string,
    to: string,
    testId: string,
  ) => (
    <Link href={href(to)} className="group block min-w-0" data-testid={testId}>
      <span className="block text-xl font-bold sm:text-2xl" style={HERO}>
        {show(value)}
      </span>
      <span className="font-mono text-[10px] uppercase tracking-wide text-accent/60 group-hover:text-accent">
        {label}
      </span>
    </Link>
  );
  const note = (text: string, to: string, testId: string) => (
    <Link
      href={href(to)}
      className="hover:text-accent hover:underline"
      data-testid={testId}
    >
      {text}
    </Link>
  );

  return (
    <PanelCard
      className={`flex flex-col justify-between overflow-hidden border-accent/30 bg-foreground text-accent sm:p-6 dark:bg-background xl:row-span-2 ${className ?? ""}`}
      data-testid="dashboard-data-products"
    >
      <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.25em] text-accent/80">
        {t("dashboard.dataProducts.label")}
      </span>
      <div className="mt-4 flex flex-1 flex-col justify-center space-y-5">
        <Link
          href={href("/data-products")}
          className="group block"
          data-testid="dashboard-dp-served"
        >
          <span
            className="block text-4xl font-bold leading-[0.85] sm:text-5xl"
            style={HERO}
          >
            {show(served.length)}
          </span>
          <span className="mt-1 block font-mono text-xs uppercase tracking-[0.15em] text-accent/70 group-hover:text-accent">
            {t("dashboard.dataProducts.served")}
          </span>
        </Link>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4">
          {number(
            healthy,
            t("dashboard.dataProducts.healthy"),
            "/data-products?health=healthy",
            "dashboard-dp-healthy",
          )}
          {number(
            served.length - healthy,
            t("dashboard.dataProducts.attention"),
            "/data-products?health=degraded,blocked,unavailable",
            "dashboard-dp-attention",
          )}
        </div>
      </div>
      <CardFootnote tone="inverted" className="border-accent/25 text-accent/55">
        {note(
          t("dashboard.dataProducts.certified", { count: certified }),
          "/data-products?badge=certified",
          "dashboard-dp-certified",
        )}
        <FootnoteDot tone="inverted" />
        {note(
          t("dashboard.dataProducts.drafts", { count: drafts }),
          "/data-products?lifecycle=draft",
          "dashboard-dp-drafts",
        )}
        {proposed > 0 && (
          <>
            <FootnoteDot tone="inverted" />
            {note(
              t("dashboard.dataProducts.proposed", { count: proposed }),
              "/data-products?lifecycle=proposed",
              "dashboard-dp-proposed",
            )}
          </>
        )}
      </CardFootnote>
    </PanelCard>
  );
}
