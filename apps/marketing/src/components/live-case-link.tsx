import { useEffect, useRef, useState } from "react";

import { emitAnalyticsEvent } from "@workspace/ui/lib/analytics-events";
import { cn } from "@workspace/ui/lib/utils";

import { translate } from "@site/src/i18n-data";
import type { Locale } from "@site/src/lib/locale";
import { useLocale } from "@site/src/lib/use-locale";

type LiveCaseLinkProps = {
  /** The live workspace. Without it the workspace is on request, by e-mail. */
  href?: string;
  caseName: string;
  locale?: Locale;
};

const CONTACT = "contact@classifyre.com";

function LiveDot({ className }: { className?: string }) {
  return (
    <span className={cn("relative inline-flex size-2", className)}>
      <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#b7ff00] opacity-75" />
      <span className="relative inline-flex size-2 rounded-full bg-[#b7ff00]" />
    </span>
  );
}

function RequestDot({ className }: { className?: string }) {
  return (
    <span
      className={cn("inline-flex size-2 rounded-full bg-black", className)}
    />
  );
}

function ArrowIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="square"
      className={cn("size-3.5", className)}
      aria-hidden="true"
    >
      <path d="M7 17 17 7" />
      <path d="M9 7h8v8" />
    </svg>
  );
}

/**
 * Every case-file post links out to its Classifyre workspace: the live one when
 * it is on the showcase (`href`), else an e-mail asking for it. This renders
 * that link twice from one real <a> each: an always-visible slab under the
 * hero, and a compact pill that takes over once the slab scrolls out of view,
 * so the link stays reachable for the whole 20+ minute read without ever
 * leaving the DOM (crawlable + no-JS-safe).
 */
export function LiveCaseLink({
  href,
  caseName,
  locale: given,
}: LiveCaseLinkProps) {
  const locale = useLocale(given);
  const t = (key: string): string => translate(locale, key, { caseName });
  const [slabVisible, setSlabVisible] = useState(true);
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setSlabVisible(entry.isIntersecting);
      },
      { rootMargin: "-88px 0px 0px 0px", threshold: 0 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const live = Boolean(href);
  const target =
    href ?? `mailto:${CONTACT}?subject=${encodeURIComponent(caseName)}`;
  const external = live ? { target: "_blank", rel: "noopener noreferrer" } : {};
  const ariaLabel = t(
    live ? "liveCase.ariaLabel" : "liveCase.requestAriaLabel",
  );
  const Dot = live ? LiveDot : RequestDot;

  const trackClick = (placement: "slab" | "pill") => {
    emitAnalyticsEvent(
      live ? "showcase_launched" : "case_access_requested",
      {
        case_name: caseName,
        placement,
        locale,
      },
    );
  };

  return (
    <>
      <div ref={sentinelRef} aria-hidden="true" className="h-px w-full" />

      <a
        href={target}
        {...external}
        data-analytics-tracked="true"
        onClick={() => trackClick("slab")}
        aria-label={ariaLabel}
        className="group mb-8 flex flex-col gap-3 rounded-xl border border-foreground/15 bg-[#b7ff00] px-5 py-4 text-black shadow-sm transition-all duration-200 hover:bg-[#c3ff29] hover:shadow-md sm:flex-row sm:items-center sm:justify-between sm:px-6"
      >
        <span className="flex items-center gap-3">
          <Dot />
          <span className="flex flex-col">
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-black/70">
              {t(live ? "liveCase.liveNamespace" : "liveCase.requestLabel")}
            </span>
            <span className="font-serif text-lg font-black uppercase tracking-[0.02em] sm:text-xl">
              {live ? t("liveCase.inspect") : t("liveCase.requestTitle")}
            </span>
          </span>
        </span>

        <span className="inline-flex shrink-0 items-center gap-2 self-start border-2 border-black bg-black px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#b7ff00] sm:self-auto">
          {live ? t("liveCase.open") : t("liveCase.requestAction")}
          <ArrowIcon className="transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </span>
      </a>

      <a
        href={target}
        {...external}
        data-analytics-tracked="true"
        onClick={() => trackClick("pill")}
        aria-label={ariaLabel}
        aria-hidden={slabVisible}
        tabIndex={slabVisible ? -1 : 0}
        className={cn(
          "group fixed bottom-5 right-5 z-40 flex items-center gap-2.5 rounded-lg border border-black/15 bg-[#b7ff00] py-2.5 pl-3 pr-4 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-black shadow-lg transition-all duration-300 ease-out sm:bottom-8 sm:right-8",
          slabVisible
            ? "pointer-events-none translate-y-3 opacity-0"
            : "translate-y-0 opacity-100 hover:-translate-y-0.5 hover:bg-[#c3ff29]",
        )}
      >
        <Dot />
        {live ? t("liveCase.openLive") : t("liveCase.requestPill")}
        <ArrowIcon />
      </a>
    </>
  );
}
