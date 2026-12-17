"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Ban,
  CircleX,
  Clock,
  Lock,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Textarea,
  ToneBadge,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@workspace/ui/components";
import type { StatusTone } from "@workspace/ui/lib/status-tone";
import { cn } from "@workspace/ui/lib/utils";
import { useTranslation } from "@/hooks/use-translation";
import type { TranslationKey } from "@/i18n";
import { formatRelative } from "@/lib/date";
import { useNsPath } from "@/lib/ns-path";
import {
  apiErrorMessage,
  decideInputConsent,
  type DataProductConsentRequestDto,
  type DataProductInputConsentDto,
  type DataProductInputOptionDto,
} from "@/lib/data-products";

const TONE: Record<DataProductInputConsentDto["status"], StatusTone> = {
  not_required: "neutral",
  auto_approved: "done",
  approved: "done",
  pending: "changed",
  rejected: "error",
};

const ICON: Record<DataProductInputConsentDto["status"], LucideIcon> = {
  not_required: ShieldCheck,
  auto_approved: ShieldCheck,
  approved: ShieldCheck,
  pending: Clock,
  rejected: CircleX,
};

/** Why a Data Product may, or may not yet, use a table: one sentence. */
export function useConsentWhy(): (consent: DataProductInputConsentDto) => string {
  const { t } = useTranslation();
  return (consent) => {
    const note = consent.note ? ` “${consent.note}”` : "";
    switch (consent.reason) {
      case "ungoverned":
        return t("dataProducts.consent.why.ungoverned");
      case "person_role":
      case "group_role":
        return t(`dataProducts.consent.why.${consent.reason}`, {
          name: consent.basis?.name ?? "—",
          role: consent.basisRole
            ? t(`dataProducts.consent.role.${consent.basisRole}`)
            : "—",
        });
      case "existing_use":
        return t("dataProducts.consent.why.existing_use");
      case "owner_decision":
        return (
          t(
            consent.status === "rejected"
              ? "dataProducts.consent.why.rejected"
              : "dataProducts.consent.why.approved",
            {
              name: consent.decidedBy?.name ?? "—",
              when: formatRelative(consent.decidedAt),
            },
          ) + note
        );
      default: {
        const names = consent.deciders.map((d) => d.name).join(", ");
        return consent.requestedAt
          ? t("dataProducts.consent.why.waiting", {
              names,
              when: formatRelative(consent.requestedAt),
            }) + note
          : t("dataProducts.consent.why.notAsked", { names });
      }
    }
  };
}

/** The status of an input as a pill; the reason is its tooltip. */
export function InputConsentBadge({
  consent,
}: {
  consent: DataProductInputConsentDto;
}) {
  const { t } = useTranslation();
  const why = useConsentWhy();
  const Icon = ICON[consent.status];
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span data-testid="dp-consent-badge" data-status={consent.status}>
          <ToneBadge tone={TONE[consent.status]}>
            <Icon className="mr-1 inline h-3 w-3" aria-hidden />
            {t(`dataProducts.consent.status.${consent.status}`)}
          </ToneBadge>
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">{why(consent)}</TooltipContent>
    </Tooltip>
  );
}

/** The same state as a small icon, for the catalog rail and table cards. */
export function InputConsentMark({
  option,
  teamName,
}: {
  option: DataProductInputOptionDto;
  teamName: string | null;
}) {
  const { t } = useTranslation();
  const why = useConsentWhy();
  const { consent } = option;
  let mark: { Icon: LucideIcon; className: string; text: string } | null = null;
  if (option.blocked) {
    mark = {
      Icon: Ban,
      className: "text-destructive",
      text: t("dataProducts.consent.blocked"),
    };
  } else if (option.problem) {
    mark = {
      Icon: Lock,
      className: "text-[var(--cb-amber)]",
      text: t(`dataProducts.consent.problem.${option.problem}`, {
        team: teamName ?? "",
      }),
    };
  } else if (consent.status !== "not_required") {
    mark = {
      Icon: ICON[consent.status],
      className: {
        auto_approved: "text-[var(--accent-ink)]",
        approved: "text-[var(--accent-ink)]",
        pending: "text-[var(--cb-amber)]",
        rejected: "text-destructive",
      }[consent.status],
      text: `${t(`dataProducts.consent.status.${consent.status}`)}. ${why(consent)}`,
    };
  }
  if (!mark) return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <mark.Icon
          className={cn("h-3 w-3 shrink-0", mark.className)}
          aria-label={mark.text}
          data-testid="dp-consent-mark"
          data-status={option.blocked ? "blocked" : consent.status}
        />
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">{mark.text}</TooltipContent>
    </Tooltip>
  );
}

/**
 * Data Products that ask to use a table, each with the decision its owner can
 * take. Used on a table's or source's Governance tab and on the dashboard.
 */
export function ConsentRequestList({
  requests,
  onDecided,
}: {
  requests: DataProductConsentRequestDto[];
  onDecided: () => void;
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  const why = useConsentWhy();
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] =
    useState<DataProductConsentRequestDto | null>(null);
  const [note, setNote] = useState("");

  const decide = async (
    request: DataProductConsentRequestDto,
    decision: "approve" | "reject",
  ) => {
    setBusy(true);
    try {
      await decideInputConsent(request.dataProductId, request.assetId, {
        decision,
        note: decision === "reject" ? note.trim() || undefined : undefined,
      });
      toast.success(
        t(
          decision === "approve"
            ? "dataProducts.consent.approvedToast"
            : "dataProducts.consent.rejectedToast",
          { product: request.dataProductName, table: request.inputName },
        ),
      );
      setRejecting(null);
      setNote("");
      onDecided();
    } catch (err) {
      toast.error(await apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <ul
        className="divide-y divide-border rounded-[6px] border-2 border-border"
        data-testid="dp-consent-requests"
      >
        {requests.map((request) => {
          const { consent } = request;
          const key = `${request.dataProductId}:${request.assetId}`;
          return (
            <li
              key={key}
              className="flex flex-wrap items-center justify-between gap-3 p-3"
              data-testid={`dp-consent-request-${request.dataProductSlug}`}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={href(`/data-products/${request.dataProductId}`)}
                    className="font-semibold underline-offset-4 hover:underline"
                  >
                    {request.dataProductName}
                  </Link>
                  <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">
                    {request.inputName}
                  </code>
                  <InputConsentBadge consent={consent} />
                </div>
                <p className="text-xs text-muted-foreground">
                  {consent.status === "pending" && consent.requestedBy
                    ? t("dataProducts.consent.askedBy", {
                        name: consent.requestedBy.name,
                        team: request.owningGroup?.name ?? "—",
                        when: formatRelative(consent.requestedAt),
                      }) + (consent.note ? ` “${consent.note}”` : "")
                    : why(consent)}
                </p>
              </div>
              {consent.canDecide && (
                <div className="flex shrink-0 items-center gap-2">
                  {consent.status !== "approved" &&
                    consent.status !== "auto_approved" && (
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => void decide(request, "approve")}
                        data-testid="dp-consent-approve"
                      >
                        {t("dataProducts.consent.approve")}
                      </Button>
                    )}
                  {consent.status !== "rejected" && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => setRejecting(request)}
                      data-testid="dp-consent-reject"
                    >
                      {t(
                        consent.status === "pending"
                          ? "dataProducts.consent.reject"
                          : "dataProducts.consent.withdraw",
                      )}
                    </Button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <Dialog
        open={rejecting !== null}
        onOpenChange={(open) => !open && setRejecting(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dataProducts.consent.rejectTitle")}</DialogTitle>
            <DialogDescription>
              {rejecting &&
                t("dataProducts.consent.rejectDesc", {
                  product: rejecting.dataProductName,
                  table: rejecting.inputName,
                })}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="dp-consent-note">
              {t("dataProducts.consent.noteLabel")}
            </Label>
            <Textarea
              id="dp-consent-note"
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejecting(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="destructive"
              disabled={busy || !rejecting}
              onClick={() => rejecting && void decide(rejecting, "reject")}
              data-testid="dp-consent-reject-confirm"
            >
              {t("dataProducts.consent.reject")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Type guard so a kind can be looked up in the translations. */
export const inputKindKey = (kind: string): TranslationKey =>
  `dataProducts.inputKind.${kind}` as TranslationKey;
