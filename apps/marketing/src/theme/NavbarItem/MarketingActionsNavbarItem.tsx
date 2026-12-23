import { siteLocale } from "@site/src/lib/locale";
import Link from "@docusaurus/Link";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import { Button } from "@workspace/ui/components/button";

import { translate } from "@site/src/i18n-data";
import { showcaseUrlFor } from "@site/src/lib/site";

/**
 * Primary marketing header actions: Deploy & Live Showcase, styled with
 * `@workspace/ui` `<Button size="sm">` and subtle crisp borders matching apps/web.
 */
export default function MarketingActionsNavbarItem({
  mobile,
}: {
  mobile?: boolean;
}) {
  const { i18n } = useDocusaurusContext();
  const locale = siteLocale(i18n.currentLocale);

  if (mobile) {
    return (
      <li className="menu__list-item flex flex-col gap-2 px-3 py-2">
        <Button
          asChild
          size="sm"
          className="h-9 w-full rounded-md bg-accent font-semibold text-black hover:bg-accent/90"
        >
          <Link to="/get/">{translate(locale, "nav.getCta")}</Link>
        </Button>
        <Button
          asChild
          variant="outline"
          size="sm"
          className="h-9 w-full rounded-md border-foreground/15 bg-background font-medium text-foreground hover:bg-muted dark:border-white/15"
        >
          <a href={showcaseUrlFor(locale)} target="_blank" rel="noreferrer">
            {translate(locale, "nav.showcase")}
          </a>
        </Button>
      </li>
    );
  }

  return (
    <div className="navbar__item hidden items-center gap-2 p-0 min-[997px]:flex">
      <Button
        asChild
        size="sm"
        className="h-9 rounded-md bg-accent px-3.5 font-semibold text-black shadow-xs hover:bg-accent/90"
      >
        <Link to="/get/">{translate(locale, "nav.getCta")}</Link>
      </Button>
      <Button
        asChild
        variant="outline"
        size="sm"
        className="h-9 rounded-md border-foreground/15 bg-background px-3.5 font-medium text-foreground shadow-xs hover:bg-muted dark:border-white/15"
      >
        <a href={showcaseUrlFor(locale)} target="_blank" rel="noreferrer">
          {translate(locale, "nav.showcase")}
        </a>
      </Button>
    </div>
  );
}
