import * as React from "react";

export function SectionHeading({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="flex min-h-6 items-center gap-2">
      <h3 className="min-w-0 flex-1 font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase">{children}</h3>
      {aside}
    </div>
  );
}
