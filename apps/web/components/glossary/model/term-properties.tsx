"use client";

import * as React from "react";
import { Check, KeyRound, Pencil, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components";
import { MICRO_LABEL, TermLink } from "@/components/glossary/glossary-ui";
import { LoadFailed } from "@/components/load-failed";
import { useCan } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";
import type { TranslationKey } from "@/i18n";
import {
  getHeldObjects,
  getProperties,
  removeProperty,
  type GlossaryPropertyDto,
  type HeldObjectDto,
  type TermPropertiesDto,
} from "@/lib/glossary-model";
import {
  decideProposal,
  semanticErrorMessage,
  type Term,
} from "@/lib/semantic-api";
import { HeldBy, PropertyStatus, PropertyValue } from "./model-words";
import { PropertyDialog, type PropertyDraft } from "./property-dialog";

function useTermProperties(term: Term, refreshKey: number) {
  const { t } = useTranslation();
  const [found, setFound] = React.useState<TermPropertiesDto | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [round, setRound] = React.useState(0);
  const { id } = term;
  React.useEffect(() => {
    let alive = true;
    setError(null);
    getProperties(id)
      .then((result) => alive && setFound(result))
      .catch(
        (cause) =>
          alive &&
          setError(semanticErrorMessage(cause, t("glossary.loadFailed"))),
      );
    return () => {
      alive = false;
    };
  }, [id, refreshKey, round, t]);
  return { found, error, retry: () => setRound((now) => now + 1) };
}

/** What an imported file asks of the data, as it is written there. */
function ImportedRules({ rules }: { rules: readonly string[] }) {
  const { t } = useTranslation();
  if (!rules.length) return null;
  return (
    <section className="space-y-2" data-testid="term-rules">
      <h2 className={MICRO_LABEL}>{t("glossary.property.rules")}</h2>
      <p className="max-w-[75ch] text-sm text-muted-foreground">
        {t("glossary.property.rulesHint")}
      </p>
      <ul className="space-y-1">
        {rules.map((rule, index) => (
          <li key={index} className="break-words font-mono text-xs">
            {rule}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Which business objects have a property that holds this value type. */
export function UsedByProperties({
  term,
  refreshKey,
}: {
  term: Term;
  refreshKey: number;
}) {
  const { t } = useTranslation();
  const { found } = useTermProperties(term, refreshKey);
  if (!found) return null;
  if (!found.usedBy.length) return <ImportedRules rules={found.rules} />;
  return (
    <>
      <section className="space-y-2" data-testid="term-used-by">
        <div className={MICRO_LABEL}>{t("glossary.property.usedBy")}</div>
        <ul className="space-y-1 text-sm">
          {found.usedBy.map((property) => (
            <li key={property.id}>
              {property.from && (
                <TermLink termKey={property.from.key}>
                  {property.from.term}
                </TermLink>
              )}{" "}
              › {property.label}
            </li>
          ))}
        </ul>
      </section>
      <ImportedRules rules={found.rules} />
    </>
  );
}

/**
 * The properties of a business object (05 §4): its own, those it inherits,
 * what is proposed, and the tables that hold it.
 */
export function TermProperties({
  term,
  refreshKey,
  onChanged,
}: {
  term: Term;
  refreshKey: number;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const canEdit = useCan("glossary.edit");
  const canApprove = useCan("glossary.approve");
  const { found, error, retry } = useTermProperties(term, refreshKey);
  const [held, setHeld] = React.useState<HeldObjectDto[] | null>(null);
  const [draft, setDraft] = React.useState<PropertyDraft | null>(null);
  const [removing, setRemoving] = React.useState<GlossaryPropertyDto | null>(
    null,
  );
  const [busy, setBusy] = React.useState<string | null>(null);

  React.useEffect(() => {
    let alive = true;
    getHeldObjects(term.key)
      .then((result) => alive && setHeld(result))
      .catch(() => alive && setHeld([]));
    return () => {
      alive = false;
    };
  }, [term.key, refreshKey]);

  async function run(id: string, action: () => Promise<unknown>, done: string) {
    setBusy(id);
    try {
      await action();
      toast.success(done);
      onChanged();
    } catch (cause) {
      toast.error(semanticErrorMessage(cause, t("glossary.actionFailed")));
    } finally {
      setBusy(null);
    }
  }
  const decide = (
    property: GlossaryPropertyDto,
    decision: "accept" | "dismiss",
  ) =>
    void run(
      property.id,
      () => decideProposal({
          kind: "PROPERTY",
          // As the review queue names it.
          id: `draft:${property.id}`,
          decision,
        }),
      t(
        decision === "accept"
          ? "glossary.proposals.accepted"
          : "glossary.proposals.dismissed",
      ),
    );

  if (error) return <LoadFailed message={error} onRetry={retry} />;
  if (!found) return <Skeleton className="h-40 w-full" />;

  return (
    <div className="space-y-6" data-testid="term-properties">
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-[75ch] text-sm text-muted-foreground">
            {found.identified
              ? t("glossary.property.intro", { object: term.term })
              : t("glossary.property.notIdentified", { object: term.term })}
          </p>
          {canEdit && (
            <Button
              size="sm"
              onClick={() => setDraft({ object: term })}
              data-testid="property-add"
            >
              <Plus className="size-4" aria-hidden />
              {t("glossary.property.add")}
            </Button>
          )}
        </div>
        {found.properties.length === 0 ? (
          <p className="text-sm">{t("glossary.property.none")}</p>
        ) : (
          <div className="overflow-x-auto rounded-[4px] border-2 border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  {(
                    [
                      "property",
                      "holds",
                      "readsAs",
                      "howMany",
                      "status",
                    ] as const
                  ).map((column) => (
                    <TableHead key={column}>
                      <span className={MICRO_LABEL}>
                        {t(`glossary.property.columns.${column}`)}
                      </span>
                    </TableHead>
                  ))}
                  <TableHead>
                    <span className="sr-only">
                      {t("glossary.columns.actions")}
                    </span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {found.properties.map((property) => (
                  <TableRow
                    key={`${property.id}:${property.from?.id ?? ""}`}
                    className="align-top"
                    data-testid={`property-${property.name}`}
                  >
                    <TableCell className="max-w-[260px] whitespace-normal py-3">
                      <span className="flex items-center gap-1.5 text-sm font-semibold">
                        {property.identifies && (
                          <KeyRound
                            className="size-3.5 shrink-0"
                            aria-label={t("glossary.property.identity")}
                          />
                        )}
                        {property.label}
                      </span>
                      <code className="text-[11px] text-muted-foreground">
                        {property.name}
                      </code>
                      {property.description && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          {property.description}
                        </p>
                      )}
                      {property.rules.map((rule, index) => (
                        <code
                          key={index}
                          className="mt-1 block break-words text-[11px]"
                          title={t("glossary.property.rulesHint")}
                        >
                          {rule}
                        </code>
                      ))}
                    </TableCell>
                    <TableCell className="whitespace-normal py-3 text-sm">
                      <PropertyValue property={property} />
                    </TableCell>
                    <TableCell className="max-w-[260px] whitespace-normal py-3 text-sm">
                      {property.readsAs}
                    </TableCell>
                    <TableCell className="py-3 text-sm">
                      {t(
                        `glossary.multiplicities.${property.multiplicity}` as TranslationKey,
                      )}
                      {property.required && (
                        <span className="block text-xs text-muted-foreground">
                          {t("glossary.property.always")}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="py-3">
                      {property.from ? (
                        <span className="text-xs text-muted-foreground">
                          {t("glossary.property.from")}{" "}
                          <TermLink
                            termKey={property.from.key}
                            className="font-normal"
                          >
                            {property.from.term}
                          </TermLink>
                        </span>
                      ) : (
                        <PropertyStatus status={property.status} />
                      )}
                    </TableCell>
                    <TableCell className="py-3">
                      {!property.from && (
                        <div className="flex justify-end gap-1">
                          {property.status === "DRAFT" && canApprove && (
                            <>
                              <Button
                                size="icon"
                                variant="outline"
                                className="size-8"
                                disabled={busy !== null}
                                aria-label={`${t("glossary.proposals.accept")}: ${property.label}`}
                                onClick={() => decide(property, "accept")}
                              >
                                <Check className="size-4" aria-hidden />
                              </Button>
                              <Button
                                size="icon"
                                variant="outline"
                                className="size-8"
                                disabled={busy !== null}
                                aria-label={`${t("glossary.proposals.dismiss")}: ${property.label}`}
                                onClick={() => decide(property, "dismiss")}
                              >
                                <X className="size-4" aria-hidden />
                              </Button>
                            </>
                          )}
                          {canEdit && (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="size-8"
                              disabled={busy !== null}
                              aria-label={`${t("glossary.edit")}: ${property.label}`}
                              onClick={() =>
                                setDraft({ object: term, property })
                              }
                            >
                              <Pencil className="size-4" aria-hidden />
                            </Button>
                          )}
                          {canEdit && property.status !== "DRAFT" && (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="size-8"
                              disabled={busy !== null}
                              aria-label={`${t("glossary.delete")}: ${property.label}`}
                              onClick={() => setRemoving(property)}
                            >
                              <Trash2 className="size-4" aria-hidden />
                            </Button>
                          )}
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      <ImportedRules rules={found.rules} />

      <section className="space-y-2">
        <h2 className={MICRO_LABEL}>{t("glossary.model.columns.heldBy")}</h2>
        {held === null ? (
          <Skeleton className="h-6 w-64" />
        ) : held.length ? (
          <HeldBy held={held} columns />
        ) : (
          <p className="text-sm text-muted-foreground">
            {t("glossary.model.heldByNone")}
          </p>
        )}
      </section>

      <PropertyDialog
        draft={draft}
        onClose={() => setDraft(null)}
        onSaved={onChanged}
      />
      <AlertDialog
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("glossary.property.removeTitle", {
                property: removing?.label ?? "",
              })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("glossary.property.removeHint")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (!removing) return;
                const { id } = removing;
                void run(
                  id,
                  () => removeProperty(term.id, id),
                  t("glossary.property.removed"),
                );
              }}
            >
              {t("glossary.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
