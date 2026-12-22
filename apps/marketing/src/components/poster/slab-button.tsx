import type { ReactNode } from "react";

import { cn } from "@workspace/ui/lib/utils";

/** A poster button: one flat slab, poster type, a second slab slides over it. */
export function SlabButton({
  href,
  tone = "ink",
  external = false,
  className,
  children,
}: {
  href: string;
  /** ink: page foreground. accent: green. line: outlined. */
  tone?: "ink" | "accent" | "line";
  external?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      data-tone={tone}
      className={cn("po-btn", className)}
      {...(external ? { target: "_blank", rel: "noreferrer" } : {})}
    >
      <span>{children}</span>
    </a>
  );
}
