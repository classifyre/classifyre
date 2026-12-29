import * as React from "react";
import { useLocation } from "@docusaurus/router";
import { Check, ChevronDown, Globe } from "lucide-react";

import { translate } from "@site/src/i18n-data";
import {
  LOCALE_INFO,
  LOCALES,
  stripLocalePrefix,
  switchPath,
  writeLocaleCookie,
  type Locale,
} from "@site/src/lib/locale";

/**
 * Language menu: a globe with a list in the header, a drop-down in the phone
 * menu. The list is in the HTML also while closed, and its entries are links,
 * so crawlers find the other languages of a page.
 *
 * Derives active locale from the URL pathname (`stripLocalePrefix`) rather than
 * trusting `i18n.currentLocale` alone — so switching languages always resets
 * `NEXT_LOCALE` and navigates cleanly to the same page in that language (topic
 * slugs differ).
 */
export default function TopicLocaleSwitcherNavbarItem({
  mobile,
}: {
  mobile?: boolean;
}) {
  const { pathname, search, hash } = useLocation();
  const [open, setOpen] = React.useState(false);
  const listId = React.useId();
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
    window.location.assign(`${switchPath(target, rest)}${search}${hash}`);
  };

  const options = LOCALES.map((id) => ({ id, label: LOCALE_INFO[id].name }));

  if (mobile) {
    return (
      <li className="menu__list-item px-3 py-2">
        <div className="relative">
          <Globe
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          {/* 16px text: iOS zooms into the page for a smaller field. */}
          <select
            value={activeLocale}
            onChange={(event) => selectLocale(event.target.value as Locale)}
            aria-label={translate(activeLocale, "chrome.language")}
            className="h-11 w-full cursor-pointer appearance-none rounded-md border border-foreground/15 bg-background pl-10 pr-10 text-base font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:border-white/15"
          >
            {options.map((opt) => (
              <option key={opt.id} value={opt.id} lang={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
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
        aria-expanded={open}
        aria-controls={listId}
        aria-label={translate(activeLocale, "chrome.language")}
        title={translate(activeLocale, "chrome.language")}
        className="inline-flex size-9 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Globe className="size-4" aria-hidden="true" />
      </button>

      <ul
        id={listId}
        hidden={!open}
        className="absolute right-0 top-full z-50 mt-2 min-w-[9.5rem] list-none rounded-lg border border-foreground/15 bg-popover p-1.5 text-popover-foreground shadow-lg dark:border-white/15"
      >
        {options.map((opt) => {
          const selected = opt.id === activeLocale;
          return (
            <li key={opt.id}>
              <a
                href={switchPath(opt.id, rest)}
                hrefLang={opt.id}
                lang={opt.id}
                aria-current={selected ? "true" : undefined}
                onClick={(event) => {
                  // A new tab opens the link itself, with the choice remembered.
                  if (event.metaKey || event.ctrlKey || event.shiftKey) {
                    writeLocaleCookie(opt.id);
                    return;
                  }
                  event.preventDefault();
                  selectLocale(opt.id);
                }}
                className="flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-foreground no-underline transition-colors hover:bg-muted hover:text-foreground hover:no-underline"
              >
                <span>{opt.label}</span>
                {selected ? (
                  <Check
                    className="size-3.5 text-accent-ink dark:text-accent"
                    aria-hidden="true"
                  />
                ) : null}
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
