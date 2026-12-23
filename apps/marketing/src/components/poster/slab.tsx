import type { CSSProperties } from "react";

import { cn } from "@workspace/ui/lib/utils";

import { leagueWidth } from "@site/src/lib/league-gothic";

/** Splits a value so that `shown` holds its last four letters or digits. */
function splitLastFour(value: string): { hidden: string; shown: string } {
  let cut = value.length;
  for (let seen = 0; cut > 0 && seen < 4;) {
    cut -= 1;
    if (value[cut] !== " ") seen += 1;
  }
  return { hidden: value.slice(0, cut), shown: value.slice(cut) };
}

/**
 * A value under a black slab: a block that drops onto the letters and lifts
 * off again. Once it lies on them, the letters under it are gone, so nothing
 * shows at its edges.
 */
export function SlabValue({
  text,
  keepLastFour = false,
  down,
  delay = 0,
  className,
}: {
  text: string;
  /** Leave the last four letters or digits out from under the slab. */
  keepLastFour?: boolean;
  down: boolean;
  delay?: number;
  className?: string;
}) {
  const share = keepLastFour
    ? leagueWidth(splitLastFour(text).hidden) / leagueWidth(text)
    : 1;
  return (
    <span
      className={cn("po-text", className)}
      style={
        {
          width: `${leagueWidth(text).toFixed(3)}em`,
          "--cut": `${(share * 100).toFixed(2)}%`,
          "--short": keepLastFour ? "0.24em" : undefined,
          "--late": `${delay}ms`,
        } as CSSProperties
      }
    >
      <span className="po-letters" data-covered={down ? "" : undefined}>
        {text}
      </span>
      <span className="po-slab" data-down={down ? "" : undefined}>
        <i className="po-slab-shade" />
        <b className="po-slab-body">
          <i className="po-face-front" />
          <i className="po-face-top" />
          <i className="po-face-bottom" />
          <i className="po-face-left" />
          <i className="po-face-right" />
        </b>
      </span>
    </span>
  );
}
