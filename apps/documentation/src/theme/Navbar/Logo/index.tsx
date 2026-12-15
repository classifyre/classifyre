import Link from "@docusaurus/Link";
import useBaseUrl from "@docusaurus/useBaseUrl";
import { softwareVersionLabel } from "@workspace/ui/lib/software-version";

export default function Logo() {
  const iconSrc = useBaseUrl("/classifyre-icon-96.webp");

  return (
    <Link
      to="/"
      className="navbar__brand flex items-center gap-2 !no-underline"
    >
      <div className="flex aspect-square size-8 items-center justify-center overflow-hidden rounded-lg">
        <img
          src={iconSrc}
          width={32}
          height={32}
          alt="Classifyre"
          className="size-full object-cover"
        />
      </div>
      <div className="grid flex-1 text-left text-sm leading-tight">
        <span className="truncate font-serif font-bold text-foreground">
          Classifyre Docs
        </span>
        <span className="truncate font-mono text-[10px] text-muted-foreground">
          {softwareVersionLabel}
        </span>
      </div>
    </Link>
  );
}
