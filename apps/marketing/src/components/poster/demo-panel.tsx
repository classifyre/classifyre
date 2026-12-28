import { siteLocale } from "@site/src/lib/locale";
import type { CSSProperties, ReactNode } from "react";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import { Pause, Play } from "lucide-react";

import { cn } from "@workspace/ui/lib/utils";

import { getHome } from "@site/src/content/home";
import { Choices } from "@site/src/components/poster/band";
import { MachineBox, useRounds } from "@site/src/components/poster/machine-box";
import type {
  Machine,
  MachineOptions,
} from "@site/src/components/poster/machine";

/**
 * A machine, the settings to choose from, and what each of them means. It
 * goes round by itself until somebody chooses. All the words are in the page
 * from the start, so they are there for search, and without any script.
 */
export function DemoPanel({
  label,
  sceneLabel,
  items,
  create,
  holdMs = 3800,
  firstMs,
  below,
  note,
  wide = false,
  className,
}: {
  /** What one is choosing here. */
  label: string;
  sceneLabel: string;
  items: readonly { name: string; say: ReactNode; icon?: ReactNode }[];
  create: (
    canvas: HTMLCanvasElement,
    options: MachineOptions,
  ) => Promise<Machine>;
  holdMs?: number;
  /** The first one stays this long; by default only a moment. */
  firstMs?: number;
  /** Something that goes with the setting, between machine and words. */
  below?: (state: number) => ReactNode;
  note?: string;
  /** From one edge of the page to the other. */
  wide?: boolean;
  className?: string;
}) {
  const { box, at, auto, calm, runs, hold, toggle, choose } = useRounds(
    items.length,
    holdMs,
    firstMs,
  );
  const { i18n } = useDocusaurusContext();
  const words = getHome(siteLocale(i18n.currentLocale)).chain;
  const Icon = auto ? Pause : Play;
  return (
    <div
      ref={box}
      className={cn("dm", className)}
      data-auto={runs ? "" : undefined}
      style={{ "--hold": `${hold}ms` } as CSSProperties}
    >
      <noscript>
        <style>
          {
            ".dm .mc,.dm-top{display:none!important}.dm-say{display:block!important}.dm-say>div[data-off]{visibility:visible!important;margin-top:1.25rem}"
          }
        </style>
      </noscript>
      <div className="dm-top">
        <Choices
          label={label}
          items={items.map(({ name, icon }, id) => ({ id, name, icon }))}
          value={at}
          onChange={choose}
        />
        {calm ? null : (
          <button
            type="button"
            className="dm-play"
            aria-label={auto ? words.pause : words.play}
            onClick={toggle}
          >
            <Icon aria-hidden="true" fill="currentColor" />
          </button>
        )}
      </div>
      <MachineBox
        label={sceneLabel}
        state={at}
        create={create}
        className={wide ? "mc-wide" : undefined}
      />
      {below?.(at)}
      <div className="dm-say" aria-live={auto ? "off" : "polite"}>
        {items.map((item, index) => (
          <div key={item.name} data-off={index === at ? undefined : ""}>
            <h3>{item.name}</h3>
            <div>{item.say}</div>
          </div>
        ))}
      </div>
      {note ? <p className="pb-note">{note}</p> : null}
    </div>
  );
}
