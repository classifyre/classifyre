import { siteLocale } from "@site/src/lib/locale";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import { ArrowUpRight } from "lucide-react";
import { docsSiteUrl } from "@workspace/ui/lib/site-links";
import { translate } from "@site/src/i18n-data";

/**
 * Docs link placed on the right side of the navbar (between Search and Language
 * switcher) with the same crisp ArrowUpRight icon used in SiteFooter.
 */
export default function DocsLinkNavbarItem({ mobile }: { mobile?: boolean }) {
  const { i18n } = useDocusaurusContext();
  const locale = siteLocale(i18n.currentLocale);
  const label = translate(locale, "nav.documentation");
  const href = `${docsSiteUrl}/`;

  if (mobile) {
    return (
      <li className="menu__list-item">
        <a
          href={href}
          target="_blank"
          rel="noreferrer"
          className="menu__link inline-flex items-center justify-between gap-2"
        >
          <span>{label}</span>
          <ArrowUpRight
            className="size-3.5 shrink-0 opacity-65"
            aria-hidden="true"
          />
        </a>
      </li>
    );
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="navbar__item navbar__link group hidden items-center gap-1 rounded-md px-2.5 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground min-[997px]:inline-flex"
    >
      <span>{label}</span>
      <ArrowUpRight
        aria-hidden="true"
        className="size-3.5 shrink-0 opacity-60 transition-transform duration-150 group-hover:-translate-y-px group-hover:translate-x-px group-hover:opacity-100"
      />
    </a>
  );
}
