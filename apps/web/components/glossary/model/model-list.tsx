"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components";
import {
  MICRO_LABEL,
  TermLink,
  TermStatusBadge,
} from "@/components/glossary/glossary-ui";
import { cn } from "@workspace/ui/lib/utils";
import { useTranslation } from "@/hooks/use-translation";
import type { HeldObjectDto, ModelObjectDto } from "@/lib/glossary-model";
import { HeldBy } from "./model-words";

const CELL = "whitespace-normal py-3 max-md:block max-md:p-0";

/** The model in words: what the drawing shows, for phones and screen readers. */
export function ModelList({
  objects,
  holders,
}: {
  objects: readonly ModelObjectDto[];
  holders: ReadonlyMap<string, readonly HeldObjectDto[]>;
}) {
  const { t } = useTranslation();
  const none = (
    <span className="text-xs text-muted-foreground">
      {t("glossary.noValue")}
    </span>
  );
  /** On a phone the columns stand under each other, each with its head. */
  const head = (column: "properties" | "heldBy") => (
    <span className={cn(MICRO_LABEL, "mb-1 block md:hidden")}>
      {t(`glossary.model.columns.${column}`)}
    </span>
  );
  return (
    <div className="h-full overflow-auto" data-testid="model-list">
      <Table className="max-md:block">
        <TableHeader className="sticky top-0 z-10 bg-card max-md:hidden">
          <TableRow>
            {(["object", "properties", "heldBy", "status"] as const).map(
              (column) => (
                <TableHead key={column}>
                  <span className={MICRO_LABEL}>
                    {t(`glossary.model.columns.${column}`)}
                  </span>
                </TableHead>
              ),
            )}
          </TableRow>
        </TableHeader>
        <TableBody className="max-md:block">
          {objects.map((object) => {
            const held = holders.get(object.key) ?? [];
            return (
              <TableRow
                key={object.id}
                className="align-top max-md:block max-md:space-y-3 max-md:p-3"
                data-testid={`model-row-${object.key}`}
              >
                <TableCell className={cn(CELL, "md:max-w-[260px]")}>
                  <TermLink termKey={object.key} className="text-sm">
                    {object.term}
                  </TermLink>
                  {object.definition && (
                    <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                      {object.definition}
                    </p>
                  )}
                </TableCell>
                <TableCell className={cn(CELL, "md:min-w-[220px]")}>
                  {head("properties")}
                  <ul className="space-y-0.5 text-sm">
                    {object.properties.map((property) => (
                      <li key={`${property.id}:${property.from?.id ?? ""}`}>
                        {property.readsAs}
                        {property.status === "DRAFT" && (
                          <span className="text-muted-foreground">
                            {" "}
                            ({t("glossary.model.proposed")})
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                  {object.properties.length === 0 && none}
                </TableCell>
                <TableCell className={CELL}>
                  {head("heldBy")}
                  {held.length ? <HeldBy held={held} /> : none}
                </TableCell>
                <TableCell className={CELL}>
                  <TermStatusBadge status={object.status} />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
