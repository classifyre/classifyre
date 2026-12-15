import * as React from "react";
import { Moon, Sun } from "lucide-react";
import type { Props } from "@theme/ColorModeToggle";
import useIsBrowser from "@docusaurus/useIsBrowser";
import { Button } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";

/**
 * 2-state Light / Dark toggle button.
 * Initial visit follows OS preference (`respectPrefersColorScheme: true`),
 * and clicking switches strictly between `light` and `dark` with no extra
 * 3rd "system" cycle state.
 */
function ColorModeToggle({
  className,
  buttonClassName,
  value,
  onChange,
}: Props) {
  const isBrowser = useIsBrowser();
  const [resolved, setResolved] = React.useState<"light" | "dark">("light");

  React.useEffect(() => {
    if (!isBrowser) return;
    if (value === "light" || value === "dark") {
      setResolved(value);
      return;
    }
    const attr = document.documentElement.getAttribute("data-theme");
    if (attr === "dark" || attr === "light") {
      setResolved(attr);
      return;
    }
    setResolved(
      window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light",
    );
  }, [isBrowser, value]);

  const isDark = value === "dark" || (value == null && resolved === "dark");
  const nextMode: "light" | "dark" = isDark ? "light" : "dark";
  const label = isDark ? "Switch to light mode" : "Switch to dark mode";

  return (
    // No display class on the wrapper: Docusaurus hides the navbar's toggle on
    // phones through `className` (the mobile menu has its own), and a
    // utility class here would override that and leave it under the search box.
    <div className={className}>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={label}
        title={label}
        disabled={!isBrowser}
        onClick={() => onChange(nextMode)}
        className={cn(
          "size-9 rounded-md text-muted-foreground hover:bg-muted/70 hover:text-foreground",
          buttonClassName,
        )}
      >
        {isDark ? (
          <Sun className="size-4" aria-hidden="true" />
        ) : (
          <Moon className="size-4" aria-hidden="true" />
        )}
      </Button>
    </div>
  );
}

export default React.memo(ColorModeToggle);
