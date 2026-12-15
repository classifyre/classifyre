import useBaseUrl from "@docusaurus/useBaseUrl";
import { SiteFooter } from "@workspace/ui/components/site-footer";
import { marketingSiteUrl } from "@workspace/ui/lib/site-links";

export default function Footer() {
  const logoSrc = useBaseUrl("/clasifyre_icon.png");
  return (
    <footer className="footer">
      <SiteFooter origin={marketingSiteUrl} logoSrc={logoSrc} />
    </footer>
  );
}
