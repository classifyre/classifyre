"use client";

import { useState, type ReactNode } from "react";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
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
import { formatDate, formatRelative } from "@/lib/date";
import { useNsPath } from "@/lib/ns-path";
import {
  apiErrorMessage,
  decideInputConsent,
  type DataProductConsentRequestDto,
  type DataProductConsentUsageDto,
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

/**
 * An approval for the team that ran the product before is asked again, and
 * reads wait for the answer: shown as waiting, not as approved. (An approval
 * asked again about new columns still serves the live version.)
 */
function shownConsent(
  consent: DataProductInputConsentDto,
): DataProductInputConsentDto {
  const change = consent.change;
  return change?.reason === "owning_group_changed" && !change.refused
    ? { ...consent, status: "pending", reason: "owning_group_changed" }
    : consent;
}

/** Why a Data Product may, or may not yet, use a table: one sentence. */
export function useConsentWhy(): (
  consent: DataProductInputConsentDto,
) => string {
  const { t } = useTranslation();
  return (given) => {
    const consent = shownConsent(given);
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
      case "new_columns":
      case "owning_group_changed":
      case "expired":
        return t(`dataProducts.consent.why.${consent.reason}`, {
          names: consent.deciders.map((d) => d.name).join(", "),
        });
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
  consent: given,
}: {
  consent: DataProductInputConsentDto;
}) {
  const consent = shownConsent(given);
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
  const consent = shownConsent(option.consent);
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

/** How long an approval lasts; null = until someone withdraws it. */
const APPROVE_FOR: {
  key: "90" | "180" | "365" | "730" | "none";
  days: number | null;
}[] = [
  { key: "90", days: 90 },
  { key: "180", days: 180 },
  { key: "365", days: 365 },
  { key: "730", days: 730 },
  { key: "none", days: null },
];

/**
 * What the owner agrees to: the product's purpose, who reads it, which
 * columns of this table it uses and with which mask, and which rows its team
 * sees. The same block on the table's Governance tab and the dashboard.
 */
export function ConsentUsage({
  usage,
  owningGroup,
}: {
  usage: DataProductConsentUsageDto;
  owningGroup: string | null;
}) {
  const { t } = useTranslation();
  const row = (label: string, value: ReactNode) => (
    <div className="grid grid-cols-[7rem_1fr] gap-2">
      <dt className="font-mono text-[10px] uppercase tracking-wide text-muted-foreground">
        {label}
      </dt>
      <dd className="min-w-0">{value}</dd>
    </div>
  );
  return (
    <dl
      className="mt-2 space-y-1.5 rounded-[4px] border border-border bg-muted/30 p-2.5 text-xs"
      data-testid="dp-consent-usage"
    >
      {row(
        t("dataProducts.consent.usage.purpose"),
        usage.purpose || (
          <span className="text-muted-foreground">
            {t("dataProducts.consent.usage.noPurpose")}
          </span>
        ),
      )}
      {row(
        t("dataProducts.consent.usage.team"),
        t("dataProducts.consent.usage.teamValue", {
          owner: usage.owner.name,
          team: owningGroup ?? "—",
        }),
      )}
      {row(
        t("dataProducts.consent.usage.readers"),
        <span className="block">
          {usage.readerGroups.length ? (
            <span>
              {usage.readerGroups
                .map((g) =>
                  g.expiresAt
                    ? t("dataProducts.consent.usage.readerUntil", {
                        name: g.name,
                        date: formatDate(g.expiresAt),
                      })
                    : g.name,
                )
                .join(", ")}
            </span>
          ) : (
            <span className="text-muted-foreground">
              {t("dataProducts.consent.usage.noReaders")}
            </span>
          )}
          <span
            className="mt-0.5 block text-xs text-muted-foreground"
            data-testid="dp-consent-readers-note"
          >
            {t("dataProducts.consent.usage.readersNote")}
          </span>
        </span>,
      )}
      {row(
        t("dataProducts.consent.usage.columns"),
        usage.columns ? (
          <span
            className="flex flex-wrap gap-1"
            data-testid="dp-consent-columns"
          >
            {usage.columns.map((c) => (
              <code
                key={c.name}
                className={cn(
                  "rounded-[3px] border px-1 py-0.5 font-mono text-[11px]",
                  c.access === "clear"
                    ? "border-border"
                    : "border-[var(--cb-amber)]/50 bg-[var(--cb-amber)]/10",
                )}
                title={t(`dataProducts.consent.usage.access.${c.access}`)}
              >
                {c.name}
                {c.access !== "clear" && (
                  <span className="ml-1 text-muted-foreground">
                    {c.mask ??
                      t(`dataProducts.consent.usage.access.${c.access}`)}
                  </span>
                )}
              </code>
            ))}
          </span>
        ) : (
          <span className="text-[var(--cb-amber)]">
            {t("dataProducts.consent.usage.untraced")}
          </span>
        ),
      )}
      {usage.rows &&
        row(
          t("dataProducts.consent.usage.rows"),
          t(`dataProducts.consent.usage.rowsValue.${usage.rows}`, {
            team: owningGroup ?? "—",
          }),
        )}
    </dl>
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
  const [approving, setApproving] =
    useState<DataProductConsentRequestDto | null>(null);
  const [approveFor, setApproveFor] = useState("365");
  const [note, setNote] = useState("");

  const decide = async (
    request: DataProductConsentRequestDto,
    decision: "approve" | "reject",
  ) => {
    setBusy(true);
    const days = APPROVE_FOR.find((o) => o.key === approveFor)?.days ?? null;
    try {
      await decideInputConsent(request.dataProductId, request.assetId, {
        decision,
        note: decision === "reject" ? note.trim() || undefined : undefined,
        ...(decision === "approve" && days
          ? { expiresAt: new Date(Date.now() + days * 86_400_000) }
          : {}),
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
      setApproving(null);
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
          const given =
            consent.status === "approved" || consent.status === "auto_approved";
          // Approved, and asked again: the live version keeps the approval.
          const change =
            consent.change && !consent.change.refused && given
              ? consent.change
              : null;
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
                  {given && consent.expiresAt && (
                    <>
                      {" "}
                      {t("dataProducts.consent.until", {
                        date: formatDate(consent.expiresAt),
                      })}
                    </>
                  )}
                </p>
                {change && (
                  <p
                    className="text-xs text-[var(--cb-amber)]"
                    data-testid="dp-consent-change"
                  >
                    {t(`dataProducts.consent.change.${change.reason}`, {
                      // Only what is new: the rest is approved already.
                      columns: (change.columns ?? [])
                        .filter(
                          (column) =>
                            !(consent.approvedColumns ?? []).includes(column),
                        )
                        .join(", "),
                    })}
                  </p>
                )}
                {request.usage && (consent.status === "pending" || change) && (
                  <ConsentUsage
                    usage={request.usage}
                    owningGroup={request.owningGroup?.name ?? null}
                  />
                )}
              </div>
              {consent.canDecide && (
                <div className="flex shrink-0 items-center gap-2">
                  {(!given || change) && (
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() => setApproving(request)}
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
                          : change
                            ? "dataProducts.consent.rejectChange"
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
        open={approving !== null}
        onOpenChange={(open) => !open && setApproving(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dataProducts.consent.approveTitle")}</DialogTitle>
            <DialogDescription>
              {approving &&
                t("dataProducts.consent.approveDesc", {
                  product: approving.dataProductName,
                  table: approving.inputName,
                })}
            </DialogDescription>
          </DialogHeader>
          {approving?.usage && (
            <ConsentUsage
              usage={approving.usage}
              owningGroup={approving.owningGroup?.name ?? null}
            />
          )}
          <div className="space-y-2">
            <Label htmlFor="dp-consent-until">
              {t("dataProducts.consent.approveFor")}
            </Label>
            <Select value={approveFor} onValueChange={setApproveFor}>
              <SelectTrigger
                id="dp-consent-until"
                data-testid="dp-consent-until"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {APPROVE_FOR.map((o) => (
                  <SelectItem key={o.key} value={o.key}>
                    {t(`dataProducts.consent.approveForOption.${o.key}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {t("dataProducts.consent.approveForHint")}
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setApproving(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              disabled={busy || !approving}
              onClick={() => approving && void decide(approving, "approve")}
              data-testid="dp-consent-approve-confirm"
            >
              {t("dataProducts.consent.approve")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
