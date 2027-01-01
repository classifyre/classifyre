import * as React from "react";
import { Check, Copy } from "lucide-react";

import { cn } from "@workspace/ui/lib/utils";
import { emitAnalyticsEvent } from "@workspace/ui/lib/analytics-events";
import { copyText } from "@workspace/ui/lib/copy-text";

import type { GetCopy } from "@site/src/content/get";
import { YOURS } from "@site/src/lib/deploy-commands";

/** Text with everything marked that is different at each reader's place. */
function Marked({ code }: { code: string }) {
  // `split` with a group in the pattern keeps what it splits at.
  return code
    .split(YOURS)
    .map((part, index) => (index % 2 ? <mark key={index}>{part}</mark> : part));
}

/** One thing to paste. The button is as large as the thing is important. */
export function CodeSlab({
  code,
  file,
  words,
  className,
}: {
  code: string;
  /** The file it goes into, or "Terminal". */
  file: string;
  words: GetCopy["code"];
  className?: string;
}) {
  const [copied, setCopied] = React.useState(false);
  React.useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(id);
  }, [copied]);
  const Icon = copied ? Check : Copy;
  return (
    <div className={cn("sl", className)}>
      <div className="sl-bar">
        <span>{file}</span>
        <button
          type="button"
          data-copied={copied ? "" : undefined}
          onClick={() =>
            void copyText(code).then((ok) => {
              if (!ok) return;
              setCopied(true);
              emitAnalyticsEvent("install_command_copied", {
                file,
                surface: "get",
              });
            })
          }
        >
          <Icon aria-hidden="true" strokeWidth={3} />
          <span aria-live="polite">{copied ? words.copied : words.copy}</span>
        </button>
      </div>
      <pre tabIndex={0}>
        <code>
          <Marked code={code} />
        </code>
      </pre>
    </div>
  );
}

/**
 * Several slabs, one after the other or one of many: the list on the left,
 * the slab on the right. All of them are in the page, for search and for
 * readers without script.
 */
export function CodeSteps({
  steps,
  words,
  numbered = false,
}: {
  steps: readonly { name: string; file: string; say: string; code: string }[];
  words: GetCopy["code"];
  numbered?: boolean;
}) {
  const [at, setAt] = React.useState(0);
  const id = React.useId();
  return (
    <div className="cx">
      <noscript>
        <style>
          {
            ".cx-list{display:none!important}.cx-panel[hidden]{display:block!important;margin-bottom:2rem}"
          }
        </style>
      </noscript>
      {steps.length > 1 ? (
        <div className="cx-list" role="group" aria-label={words.steps}>
          {steps.map((step, index) => (
            <button
              key={step.name}
              type="button"
              aria-pressed={index === at}
              aria-controls={`${id}-${index}`}
              onClick={() => setAt(index)}
            >
              {numbered ? <b>{index + 1}</b> : null}
              <span>{step.name}</span>
            </button>
          ))}
        </div>
      ) : null}
      <div>
        {steps.map((step, index) => (
          <div
            key={step.name}
            id={`${id}-${index}`}
            className="cx-panel"
            hidden={index !== at}
          >
            <p>{step.say}</p>
            <CodeSlab code={step.code} file={step.file} words={words} />
            {step.code.search(YOURS) >= 0 ? (
              <p className="sl-yours">{words.yours}</p>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
