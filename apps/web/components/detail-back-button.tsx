"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { useTranslation } from "@/hooks/use-translation";
import { nsPath } from "@/lib/ns-path";

type DetailBackButtonProps = {
  /** Namespace-relative list route, e.g. "/sources". Prefixed with the slug. */
  fallbackHref: string;
  className?: string;
  /** Asked instead of going back, while a form holds unsaved changes. */
  onLeave?: () => void;
};

export function DetailBackButton({
  fallbackHref,
  className,
  onLeave,
}: DetailBackButtonProps) {
  const router = useRouter();
  const { t } = useTranslation();

  const handleClick = () => {
    if (onLeave) {
      onLeave();
      return;
    }
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
      return;
    }
    router.push(nsPath(fallbackHref));
  };

  return (
    <Button
      variant="outline"
      size="icon"
      aria-label={t("common.back")}
      className={cn("rounded-[4px] border-2 border-border ", className)}
      onClick={handleClick}
    >
      <ArrowLeft className="h-4 w-4" />
    </Button>
  );
}
