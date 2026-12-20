import * as React from "react";
import { Check, CheckCircle2, Copy } from "lucide-react";

import type { Locale } from "@site/src/lib/locale";

export type OdpsPreviewProps = {
  locale: Locale;
  badge: string;
  odpsTitle: string;
  odpsSummary: string;
  odpsYaml: string;
  odcsTitle: string;
  odcsSummary: string;
  odcsYaml: string;
};

function CopyYamlButton({
  yaml,
  locale,
}: {
  yaml: string;
  locale: Locale;
}) {
  const [copied, setCopied] = React.useState(false);

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(yaml);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in restricted browser context
    }
  };

  return (
    <button
      type="button"
      onClick={onCopy}
      className="inline-flex cursor-pointer items-center gap-1.5 border border-white/25 bg-white/5 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white transition-colors hover:border-accent hover:text-accent"
    >
      {copied ? (
        <>
          <Check className="size-3 text-accent" />
          {locale === "de" ? "Kopiert" : "Copied"}
        </>
      ) : (
        <>
          <Copy className="size-3" />
          {locale === "de" ? "YAML kopieren" : "Copy YAML"}
        </>
      )}
    </button>
  );
}

/**
 * Crawlable Bitol ODPS v1.1.0 + ODCS v3.2.0 YAML preview.
 * Uses native `<details>` + `<pre><code>` (both open in static HTML or verified
 * through llms-rehype.ts) so Google Search and AI assistants index the full
 * schema-validated YAML verbatim.
 */
export function OdpsPreview({
  locale,
  badge,
  odpsTitle,
  odpsSummary,
  odpsYaml,
  odcsTitle,
  odcsSummary,
  odcsYaml,
}: OdpsPreviewProps) {
  return (
    <div className="space-y-4">
      <div className="inline-flex items-center gap-2 border border-accent bg-accent/15 px-3 py-1.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.14em] text-accent">
        <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
        <span>{badge}</span>
      </div>

      {/* ODPS v1.1.0 manifest */}
      <details
        open
        className="group border-2 border-white/20 bg-white/[0.03]"
      >
        <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 border-b border-white/15 px-4 py-3 font-mono text-xs font-bold text-white marker:content-none">
          <span>
            <span className="text-accent">{odpsTitle}</span>
            <span className="ml-2 font-normal text-white/65">
              — {odpsSummary}
            </span>
          </span>
        </summary>
        <div className="relative p-4">
          <div className="mb-2 flex justify-end">
            <CopyYamlButton yaml={odpsYaml} locale={locale} />
          </div>
          <pre className="m-0 max-h-[420px] overflow-auto bg-black/70 p-4 font-mono text-[11.5px] leading-6 text-white/90">
            <code>{odpsYaml}</code>
          </pre>
        </div>
      </details>

      {/* Linked ODCS v3.2.0 contract */}
      <details className="group border-2 border-white/20 bg-white/[0.03]">
        <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 border-b border-white/15 px-4 py-3 font-mono text-xs font-bold text-white marker:content-none">
          <span>
            <span className="text-accent">{odcsTitle}</span>
            <span className="ml-2 font-normal text-white/65">
              — {odcsSummary}
            </span>
          </span>
        </summary>
        <div className="relative p-4">
          <div className="mb-2 flex justify-end">
            <CopyYamlButton yaml={odcsYaml} locale={locale} />
          </div>
          <pre className="m-0 max-h-[420px] overflow-auto bg-black/70 p-4 font-mono text-[11.5px] leading-6 text-white/90">
            <code>{odcsYaml}</code>
          </pre>
        </div>
      </details>
    </div>
  );
}
