"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronDown, Siren } from "lucide-react";
import { api, type CaseResponseDto } from "@workspace/api-client";
import { Button } from "@workspace/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";
import { AddToCaseDialog } from "@/components/case-target/add-to-case-dialog";
import type { CaseCandidate } from "@/components/case-target/case-target";
import { useCan } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";
import type { AffectedRef } from "@/lib/incidents";
import { useNsPath } from "@/lib/ns-path";

const NO_CANDIDATES: CaseCandidate[] = [];
const ALERT = "border-destructive text-destructive hover:text-destructive";

/**
 * In the head of a source, workflow or Data Product: the incident that is
 * open about it, or the way to open one.
 */
export function IncidentButton({ type, id, name }: AffectedRef & { name: string }) {
  const { t } = useTranslation();
  const nsPath = useNsPath();
  const canView = useCan("case.view");
  const canEdit = useCan("case.edit");
  const [incidents, setIncidents] = React.useState<CaseResponseDto[] | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [reads, setReads] = React.useState(0);

  React.useEffect(() => {
    if (!canView) return;
    let active = true;
    setIncidents(null);
    api.cases
      .casesControllerList({ affectedType: type, affectedId: id, status: ["OPEN", "IN_PROGRESS"], limit: 10 })
      .then(
        (res) => active && setIncidents(res.items),
        // The page works without it.
        () => undefined,
      );
    return () => {
      active = false;
    };
  }, [canView, type, id, reads]);

  if (!incidents) return null;

  const [only] = incidents;
  if (only && incidents.length === 1) {
    return (
      <Button asChild variant="outline" size="sm" className={ALERT}>
        <Link href={nsPath(`/incidents/${only.id}`)} title={only.title} data-testid="incident-link">
          <Siren className="size-4" aria-hidden />
          <span className="max-w-56 truncate">{t("incidents.button.show", { title: only.title })}</span>
        </Link>
      </Button>
    );
  }
  if (only) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className={ALERT} data-testid="incident-menu">
            <Siren className="size-4" aria-hidden />
            {t("incidents.button.showMany", { count: incidents.length })}
            <ChevronDown className="size-3.5" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-w-80">
          {incidents.map((incident) => (
            <DropdownMenuItem key={incident.id} asChild>
              <Link href={nsPath(`/incidents/${incident.id}`)}>
                <span className="truncate">{incident.title}</span>
              </Link>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }
  if (!canEdit) return null;
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setAdding(true)} data-testid="open-incident">
        <Siren className="size-4" aria-hidden />
        {t("incidents.button.open")}
      </Button>
      <AddToCaseDialog
        open={adding}
        onOpenChange={setAdding}
        candidates={NO_CANDIDATES}
        affected={{ type, id, name }}
        onAdded={() => setReads((n) => n + 1)}
      />
    </>
  );
}
