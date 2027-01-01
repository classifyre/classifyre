"use client";

import { emitAnalyticsEvent } from "@workspace/ui/lib/analytics-events";
import { copyText } from "@workspace/ui/lib/copy-text";
import * as React from "react";

import { Button } from "./button";
import { cn } from "../lib/utils";
import {
  dockerImageTag,
  dockerRunLines,
  type RunLine,
} from "./docker-run-data";

/**
 * The `docker run` line that starts Classifyre, with a copy button.
 *
 * This replaced a platform-detecting download grid, and the difference is the
 * point: there is one artifact now, identical on every operating system, so
 * there is nothing to detect and nothing to choose. Shared by the marketing
 * site's landing page and /get, and by the docs site's install pages, so all
 * three quote the same command.
 *
 * Pinned to `softwareVersion` — the same value the Helm install command uses,
 * read from the workspace package.json, which the release workflow stamps
 * before it builds these sites. So the tag a visitor copies is the release
 * that was current when the page was published, not a moving `latest` that may
 * have shifted under them.
 *
 * Each line carries a short note rendered beside it rather than inline: a `#`
 * comment would be copied along with the command, and the volumes are the part
 * people delete without knowing what they cost. Without them the database, the
 * credential key and the cached Python dependencies live in the container's
 * writable layer and die with the next `docker rm` — which is exactly what an
 * upgrade does. `--shm-size` is the same kind of trap: Postgres puts
 * parallel-query buffers in /dev/shm, and Docker's 64 MB default is small
 * enough that a large query fails mid-scan.
 *
 * `-p 5433:5433` publishes the SQL gateway, on in the image by default: Power
 * BI, Excel, DBeaver and psql connect to it with a SQL connection made in the
 * app. 5433, not 5432, because the container's own PostgreSQL holds 5432 and a
 * laptop often runs one of its own. Leave the line out and the app says the
 * endpoint cannot be reached.
 */
export interface DockerRunCopy {
  copy: string;
  copied: string;
  copyCommand: string;
}

const DEFAULT_COPY: DockerRunCopy = {
  copy: "Copy",
  copied: "Copied",
  copyCommand: "Copy command",
};

export function DockerRunBlock({
  tag = dockerImageTag,
  label,
  className,
  tone = "light",
  showNotes = true,
  lines: linesOverride,
  copy: copyOverride,
}: {
  /** Image tag to quote. Defaults to the version this site was built from. */
  tag?: string;
  label?: string;
  className?: string;
  /** "dark" for the black cluster card, which inverts the palette. */
  tone?: "light" | "dark";
  /** Notes need horizontal room; drop them in a narrow column. */
  showNotes?: boolean;
  /** Translated command notes; defaults to the English `dockerRunLines`. */
  lines?: RunLine[];
  /** Copy-button labels; defaults to English. */
  copy?: Partial<DockerRunCopy>;
}) {
  const [copied, setCopied] = React.useState(false);
  const lines = linesOverride ?? dockerRunLines(tag);
  const command = lines.map((line) => line.code).join("\n");
  const text = { ...DEFAULT_COPY, ...copyOverride };
  const dark = tone === "dark";

  const copy = async () => {
    // Flattened to one line: a pasted continuation backslash is the most
    // common way this command arrives broken in someone's terminal.
    // A refused copy is not worth an error state: the command is right there
    // to select by hand.
    if (!(await copyText(command.replace(/ \\\n\s+/g, " ")))) return;
    emitAnalyticsEvent("install_command_copied", {
      method: "docker",
      tag,
    });
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className={cn("min-w-0", className)}>
      {label && (
        <span
          className={cn(
            "font-mono text-[10px] font-bold uppercase tracking-[0.2em]",
            // `dark` means a black panel in *both* themes, so its ink is
            // literal white — `primary-foreground` flips with the theme and
            // went invisible on black in dark mode.
            dark ? "text-white/55" : "text-muted-foreground",
          )}
        >
          {label}
        </span>
      )}

      <div className="relative mt-2 min-w-0">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => void copy()}
          aria-label={copied ? text.copied : text.copyCommand}
          className={cn(
            "absolute right-1.5 top-1.5 z-10 h-7 px-2 font-mono text-[10px] font-bold uppercase tracking-[0.14em]",
            dark
              ? "text-white/70 hover:bg-white/10 hover:text-white"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {copied ? text.copied : text.copy}
        </Button>

        {/* A <pre> wrapper keeps this selectable and copyable as one command
            even though each line is its own row: the notes live in a sibling
            column that selection skips, and every code cell is preformatted. */}
        <pre
          className={cn(
            "min-w-0 overflow-x-auto rounded-md border py-3.5 pl-4 pr-14 font-mono text-[11.5px] leading-6 sm:text-xs [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
            dark
              ? "border-white/15 bg-white/[0.06] text-white/90"
              : "border-foreground/15 bg-[#f6f8fa] text-[#1f2328] dark:border-white/15 dark:bg-[#141416] dark:text-[#f3f4f6]",
          )}
        >
          <code className="block">
            {lines.map((line) => (
              <span key={line.code} className="flex items-baseline gap-4">
                <span className="whitespace-pre">{line.code}</span>
                {showNotes && line.note && (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "ml-auto hidden shrink-0 select-none whitespace-nowrap text-[10px] italic md:inline",
                      dark
                        ? "text-white/45"
                        : "text-muted-foreground/70",
                    )}
                  >
                    {line.note}
                  </span>
                )}
              </span>
            ))}
          </code>
        </pre>
      </div>
    </div>
  );
}

/** "Then open localhost:3000" — the step people forget to write down. */
export function DockerRunHint({ className }: { className?: string }) {
  return (
    <p className={cn("text-xs text-muted-foreground", className)}>
      Then open{" "}
      <a
        href="http://localhost:3000"
        className="font-mono underline-offset-4 hover:underline"
      >
        localhost:3000
      </a>{" "}
      and sign in as <span className="font-mono">classifyre</span> /{" "}
      <span className="font-mono">classifyre</span> (temporary password, changed
      on first sign-in). Needs Docker and 4 GB of memory.
    </p>
  );
}
