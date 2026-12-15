import * as React from "react";
import { useLocation } from "@docusaurus/router";
import { Check, Globe } from "lucide-react";

import { translate } from "@site/src/i18n-data";
import {
  stripLocalePrefix,
  withLocalePrefix,
  writeLocaleCookie,
  type Locale,
} from "@site/src/lib/locale";

/**
 * Globe dropdown language switcher aligned with apps/web header actions.
 *
 * Derives active locale from the URL pathname (`stripLocalePrefix`) rather than
 * trusting `i18n.currentLocale` alone — so switching languages always resets
 * `NEXT_LOCALE` and navigates cleanly to the paired EN/DE route (including
 * asymmetric topic slugs).
 */
export default function TopicLocaleSwitcherNavbarItem({
  mobile,
}: {
  mobile?: boolean;
}) {
  const { pathname, search, hash } = useLocation();
  const [open, setOpen] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);

  const { locale: activeLocale, rest } = stripLocalePrefix(pathname || "/");

  React.useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const selectLocale = (target: Locale) => {
    setOpen(false);
    writeLocaleCookie(target);
    if (target === activeLocale) return;
    const nextPath = withLocalePrefix(target, rest);
    const normalized = nextPath.endsWith("/") ? nextPath : `${nextPath}/`;
    window.location.assign(`${normalized}${search}${hash}`);
  };

  const options: Array<{ id: Locale; label: string }> = [
    { id: "en", label: translate(activeLocale, "chrome.englishName") },
    { id: "de", label: translate(activeLocale, "chrome.germanName") },
  ];

  if (mobile) {
    return (
      <li className="menu__list-item px-3 py-2">
        <div className="mb-2 flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          <Globe className="size-3.5" aria-hidden="true" />
          {translate(activeLocale, "chrome.language")}
        </div>
        <div className="flex gap-2">
          {options.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => selectLocale(opt.id)}
              className={
                opt.id === activeLocale
                  ? "flex-1 cursor-pointer rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-black"
                  : "flex-1 cursor-pointer rounded-md border border-foreground/15 bg-background px-3 py-1.5 text-xs font-medium text-foreground dark:border-white/15"
              }
            >
              {opt.label}
            </button>
          ))}
        </div>
      </li>
    );
  }

  return (
    <div
      ref={containerRef}
      className="navbar__item relative hidden p-0 min-[997px]:block"
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={translate(activeLocale, "chrome.language")}
        title={translate(activeLocale, "chrome.language")}
        className="inline-flex size-9 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Globe className="size-4" aria-hidden="true" />
      </button>

      {open ? (
        <ul
          role="listbox"
          aria-label={translate(activeLocale, "chrome.language")}
          className="absolute right-0 top-full z-50 mt-2 min-w-[9.5rem] list-none rounded-lg border border-foreground/15 bg-popover p-1.5 text-popover-foreground shadow-lg dark:border-white/15"
        >
          {options.map((opt) => {
            const selected = opt.id === activeLocale;
            return (
              <li key={opt.id} role="option" aria-selected={selected}>
                <button
                  type="button"
                  onClick={() => selectLocale(opt.id)}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-md border-0 bg-transparent px-2.5 py-1.5 text-left text-xs font-medium text-foreground transition-colors hover:bg-muted"
                >
                  <span>{opt.label}</span>
                  {selected ? (
                    <Check
                      className="size-3.5 text-accent-ink dark:text-accent"
                      aria-hidden="true"
                    />
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
