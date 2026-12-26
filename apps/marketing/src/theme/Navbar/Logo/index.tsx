import { siteLocale } from "@site/src/lib/locale";
import { getSite } from "@site/src/content/site";
import Link from "@docusaurus/Link";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

export default function Logo() {
  const { i18n } = useDocusaurusContext();
  const locale = siteLocale(i18n.currentLocale);

  return (
    <Link
      to="/"
      className="navbar__brand flex items-center gap-2 !no-underline"
    >
      <div className="flex aspect-square size-8 items-center justify-center overflow-hidden rounded-lg">
        <img
          src="/classifyre-icon-96.webp"
          width={32}
          height={32}
          alt="Classifyre"
          className="size-full object-cover"
        />
      </div>
      <div className="grid flex-1 text-left text-sm leading-tight">
        <span className="truncate font-serif font-bold text-foreground">
          Classifyre
        </span>
        <span className="truncate font-mono text-[10px] text-muted-foreground">
          {getSite(locale).brandLine}
        </span>
      </div>
    </Link>
  );
}
