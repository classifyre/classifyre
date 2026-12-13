"use client";

import * as React from "react";
import { toast } from "sonner";
import { OneTimeSecret } from "@/components/one-time-secret";
import { useTranslation } from "@/hooks/use-translation";
import { copyText } from "@workspace/ui/lib/copy-text";

/** A signing secret on screen, to copy into the receiver. */
export function SecretReveal({
  title,
  secret,
  previousSecret,
  onDismiss,
}: {
  title: string;
  secret: string;
  /** The old secret, still signing during a rotation. */
  previousSecret?: string | null;
  onDismiss?: () => void;
}) {
  const { t } = useTranslation();
  const copy = async (value: string) => {
    if (await copyText(value)) toast.success(t("webhooks.secret.copied"));
    else toast.error(t("webhooks.secret.copyFailed"));
  };
  return (
    <OneTimeSecret
      title={title}
      description={t("webhooks.secret.revealDesc")}
      value={secret}
      copyLabel={t("webhooks.secret.copy")}
      dismissLabel={t("webhooks.secret.hide")}
      onCopy={(value) => void copy(value)}
      onDismiss={onDismiss}
      testId="webhook-secret-reveal"
      valueTestId="webhook-secret-value"
    >
      {previousSecret ? (
        <p className="text-xs text-muted-foreground">
          {t("webhooks.secret.previousStillSigns")}{" "}
          <span className="font-mono break-all">{previousSecret}</span>
        </p>
      ) : null}
    </OneTimeSecret>
  );
}
