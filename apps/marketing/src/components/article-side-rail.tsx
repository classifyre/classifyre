import { useState } from "react";
import Link from "@docusaurus/Link";
import { ArrowLeft } from "lucide-react";

import { cn } from "@workspace/ui/lib/utils";

import { translate } from "@site/src/i18n-data";
import type { Locale } from "@site/src/lib/locale";
import { useLocale } from "@site/src/lib/use-locale";

type ArticleSideRailProps = {
  title: string;
  path: string;
  tags?: string[];
  backHref?: string;
  backLabel?: string;
  locale?: Locale;
};

function XIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

function LinkedInIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      {...props}
    >
      <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6Z" />
      <rect width="4" height="12" x="2" y="9" />
      <circle cx="4" cy="4" r="2" />
    </svg>
  );
}

function MailIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <rect width="20" height="16" x="2" y="4" rx="2" />
      <path d="m3 6 9 6 9-6" />
    </svg>
  );
}

function LinkIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M9 17H7A5 5 0 0 1 7 7h2" />
      <path d="M15 7h2a5 5 0 1 1 0 10h-2" />
      <line x1="8" x2="16" y1="12" y2="12" />
    </svg>
  );
}

function CheckIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function useShareActions(title: string, path: string) {
  const [copied, setCopied] = useState(false);

  const resolveUrl = () =>
    typeof window !== "undefined" ? `${window.location.origin}${path}` : path;

  const shareOnX = () => {
    const text = encodeURIComponent(title);
    window.open(
      `https://twitter.com/intent/tweet?text=${text}&url=${encodeURIComponent(resolveUrl())}`,
      "_blank",
      "noopener,noreferrer",
    );
  };

  const shareOnLinkedIn = () => {
    window.open(
      `https://www.linkedin.com/shareArticle?mini=true&url=${encodeURIComponent(resolveUrl())}&title=${encodeURIComponent(title)}`,
      "_blank",
      "noopener,noreferrer",
    );
  };

  const shareViaEmail = () => {
    const subject = encodeURIComponent(title);
    const body = encodeURIComponent(`${title}\n\n${resolveUrl()}`);
    window.location.href = `mailto:?subject=${subject}&body=${body}`;
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(resolveUrl());
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard API unavailable; fail silently.
    }
  };

  return { copied, shareOnX, shareOnLinkedIn, shareViaEmail, copyLink };
}

const iconButtonClass =
  "inline-flex size-8 cursor-pointer items-center justify-center rounded-md border border-foreground/15 bg-background text-muted-foreground shadow-xs transition-colors hover:border-foreground/30 hover:bg-muted hover:text-foreground dark:border-white/15 dark:hover:border-white/30";

function ShareRow({
  title,
  path,
  className,
  locale: given,
}: {
  title: string;
  path: string;
  className?: string;
  locale?: Locale;
}) {
  const locale = useLocale(given);
  const t = (key: string): string => translate(locale, key);
  const { copied, shareOnX, shareOnLinkedIn, shareViaEmail, copyLink } =
    useShareActions(title, path);

  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      <button
        type="button"
        aria-label={t("share.x")}
        title={t("share.x")}
        onClick={shareOnX}
        className={iconButtonClass}
      >
        <XIcon className="size-3.5" />
      </button>
      <button
        type="button"
        aria-label={t("share.linkedIn")}
        title={t("share.linkedIn")}
        onClick={shareOnLinkedIn}
        className={iconButtonClass}
      >
        <LinkedInIcon className="size-3.5" />
      </button>
      <button
        type="button"
        aria-label={t("share.email")}
        title={t("share.email")}
        onClick={shareViaEmail}
        className={iconButtonClass}
      >
        <MailIcon className="size-3.5" />
      </button>
      <button
        type="button"
        aria-label={copied ? t("share.copied") : t("share.copy")}
        title={copied ? t("share.copied") : t("share.copy")}
        onClick={copyLink}
        className={cn(
          iconButtonClass,
          copied &&
            "border-accent bg-accent text-black hover:bg-accent hover:text-black",
        )}
      >
        {copied ? (
          <CheckIcon className="size-3.5" />
        ) : (
          <LinkIcon className="size-3.5" />
        )}
      </button>
    </div>
  );
}

/**
 * Clean inline editorial metadata & share bar placed beneath the article hero.
 * Never uses `position: fixed` so it cannot overlap the hero, video embeds,
 * tables, or body copy at any viewport width.
 */
export function ArticleSideRail({
  title,
  path,
  tags,
  backHref = "/blog/cases/",
  backLabel = "All case files",
  locale: given,
}: ArticleSideRailProps) {
  const locale = useLocale(given);
  const t = (key: string): string => translate(locale, key);
  const normalizedBack = backHref.endsWith("/") ? backHref : `${backHref}/`;

  return (
    <aside
      aria-label={t("share.share")}
      className="not-prose mb-10 flex flex-col gap-4 rounded-xl border border-foreground/12 bg-card/70 px-4 py-3.5 dark:border-white/12 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-5"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Link
          to={normalizedBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground no-underline transition-colors hover:text-accent-ink dark:hover:text-accent"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          {backLabel}
        </Link>

        {tags && tags.length > 0 ? (
          <>
            <span
              aria-hidden="true"
              className="hidden h-4 w-px bg-foreground/15 dark:bg-white/15 sm:inline-block"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              {tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-md border border-foreground/12 bg-muted/60 px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-muted-foreground dark:border-white/10"
                >
                  {tag}
                </span>
              ))}
            </div>
          </>
        ) : null}
      </div>

      <div className="flex items-center gap-2.5 border-t border-foreground/10 pt-3 dark:border-white/10 sm:border-t-0 sm:pt-0">
        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          {t("share.share")}
        </span>
        <ShareRow title={title} path={path} locale={locale} />
      </div>
    </aside>
  );
}
