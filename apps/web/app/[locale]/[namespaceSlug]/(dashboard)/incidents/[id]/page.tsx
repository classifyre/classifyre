"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowLeft, Loader2 } from "lucide-react";
import { api } from "@workspace/api-client";
import { Button } from "@workspace/ui/components/button";
import { useNamespace } from "@/components/namespace-provider";
import { useTranslation } from "@/hooks/use-translation";
import { useNsPath } from "@/lib/ns-path";
import { recentCasesList, recordOpened } from "@/lib/recently-opened";
import { useRouteId } from "@/lib/use-route-id";

// Client-only: React Flow measures the DOM.
const CaseBoard = dynamic(
  () => import("@/components/case-board/case-board").then((m) => m.CaseBoard),
  { ssr: false },
);

export default function CaseWorkspacePage() {
  const caseId = useRouteId();
  const { slug } = useNamespace();
  const nsPath = useNsPath();
  const { t } = useTranslation();
  const [state, setState] = React.useState<"loading" | "found" | "error">(
    "loading",
  );

  // The cases page opens with the cases opened last.
  React.useEffect(() => {
    if (caseId) recordOpened(recentCasesList(slug), caseId);
  }, [caseId, slug]);

  React.useEffect(() => {
    if (!caseId) return;
    let active = true;
    setState("loading");
    api.cases
      .casesControllerFindOne({ id: caseId })
      .then(() => active && setState("found"))
      .catch(() => active && setState("error"));

    return () => {
      active = false;
    };
  }, [caseId]);

  if (state === "loading") {
    return (
      <div className="flex h-96 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (state === "error") {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-20 text-center">
        <p className="text-sm text-muted-foreground">
          {t("cases.detail.notFound")}
        </p>
        <Button variant="outline" asChild>
          <Link href={nsPath("/incidents")}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            {t("cases.detail.backToCases")}
          </Link>
        </Button>
      </div>
    );
  }

  return <CaseBoard caseId={caseId} />;
}
