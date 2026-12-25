"use client";

import * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

interface PageHeadingProps extends React.ComponentProps<"h1"> {
  /**
   * The heading is a name somebody gave a record (a source, a term). It is
   * shown as written: uppercase would hide `Orders` against `orders`.
   */
  record?: boolean;
}

/** The one `h1` of a page. See `ia/patterns.md`, "Headings". */
export function PageHeading({ record, className, ...props }: PageHeadingProps) {
  return (
    <h1
      className={cn(
        "font-serif text-3xl font-black",
        record ? "tracking-[0.02em]" : "uppercase tracking-[0.08em]",
        className,
      )}
      {...props}
    />
  );
}

interface PageTitleProps extends React.ComponentProps<"div"> {
  title: string;
  description?: string;
  /** See {@link PageHeading}. */
  record?: boolean;
}

export function PageTitle({
  title,
  description,
  record,
  className,
  ...props
}: PageTitleProps) {
  return (
    <div className={cn("space-y-1", className)} {...props}>
      <PageHeading record={record}>{title}</PageHeading>
      {description && (
        <p className="text-sm text-muted-foreground">{description}</p>
      )}
    </div>
  );
}
