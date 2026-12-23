"use client";

import { useRouter, usePathname } from "next/navigation";
import { Button } from "@workspace/ui/components/button";
import { Globe } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";
import { useInstanceSettings } from "./instance-settings-provider";
import { useTranslation } from "@/hooks/use-translation";
import { localeSwitchHref } from "@/lib/app-path";
import { loadTranslations } from "@/i18n";
import {
  LANGUAGE_NAMES,
  LANGUAGES,
  type ResolvedLanguage,
} from "@/lib/locale-detection";

export const LANGUAGE_OPTIONS = LANGUAGES.map((value) => ({
  value,
  label: LANGUAGE_NAMES[value],
}));

/** The current language and the navigation that switches it (shared with the header's mobile menu). */
export function useSwitchLanguage() {
  const { resolvedLanguage, setLanguageOverride } = useInstanceSettings();
  const router = useRouter();
  const pathname = usePathname();

  /**
   * Language is addressable, so switching it is a navigation, not just a
   * preference: the URL prefix decides `<html lang>` and every server-rendered
   * title. The cookie is still written — it is what a build (which
   * has no rewrites) and any unprefixed entry URL read.
   */
  const switchLanguage = (language: ResolvedLanguage) => {
    // Fetched while the navigation runs, so the new page has its texts.
    void loadTranslations(language);
    setLanguageOverride(language);

    // Query and hash come from `window` rather than `useSearchParams()`: this
    // runs in a click handler, and the hook would force every page mounting
    // this switcher — including the workspace directory — into a client-side
    // render bailout at build time.
    const suffix =
      typeof window === "undefined"
        ? ""
        : window.location.search + window.location.hash;
    router.replace(localeSwitchHref(pathname ?? "/", language, suffix));
  };

  return { resolvedLanguage, switchLanguage };
}

export function LanguageSwitcher() {
  const { t } = useTranslation();
  const { resolvedLanguage, switchLanguage } = useSwitchLanguage();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative rounded-[4px] border-2 border-transparent hover:border-border"
        >
          <Globe className="h-5 w-5" />
          <span className="sr-only">{t("common.language")}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup
          value={resolvedLanguage}
          onValueChange={(value) => {
            switchLanguage(value as ResolvedLanguage);
          }}
        >
          {LANGUAGE_OPTIONS.map((opt) => (
            <DropdownMenuRadioItem key={opt.value} value={opt.value}>
              {opt.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
