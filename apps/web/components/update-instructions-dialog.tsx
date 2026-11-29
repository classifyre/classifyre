"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, Check, Copy } from "lucide-react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components";
import { docsSiteUrl } from "@workspace/ui/lib/site-links";
import { useTranslation } from "@/hooks/use-translation";
import type { DeploymentInfo } from "@/lib/deployment-info";
import { updateCommand } from "@/lib/update-command";

// The published docs, not the copy bundled in this (older) version.
const GUIDES = {
  docker: `${docsSiteUrl}/deployment/docker/#update`,
  kubernetes: `${docsSiteUrl}/deployment/kubernetes/#upgrading`,
  unknown: `${docsSiteUrl}/deployment/upgrade-and-versioning/`,
};

function useDeployment(open: boolean): DeploymentInfo | null {
  const [deployment, setDeployment] = useState<DeploymentInfo | null>(null);

  useEffect(() => {
    if (!open || deployment) return;
    void fetch("/auth/deployment/", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : Promise.reject()))
      .then((info: DeploymentInfo) => setDeployment(info))
      .catch(() => setDeployment({ kind: "unknown" }));
  }, [open, deployment]);

  return deployment;
}

function Command({ value }: { value: string }) {
  const { t } = useTranslation();
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  const copy = () => {
    // No clipboard on a plain-http address other than localhost.
    const written = navigator.clipboard
      ? navigator.clipboard.writeText(value)
      : Promise.reject();
    void written
      .then(() => setState("copied"))
      .catch(() => setState("failed"))
      .finally(() => setTimeout(() => setState("idle"), 2500));
  };

  return (
    <div className="space-y-2">
      <code
        data-testid="update-command"
        className="block select-all whitespace-pre-wrap [overflow-wrap:anywhere] rounded-[4px] border bg-muted/40 px-3 py-2 font-mono text-xs"
      >
        {value}
      </code>
      <Button type="button" size="sm" onClick={copy}>
        {state === "copied" ? (
          <Check className="h-3.5 w-3.5" />
        ) : (
          <Copy className="h-3.5 w-3.5" />
        )}
        {state === "copied"
          ? t("settings.version.update.copied")
          : t("settings.version.update.copy")}
      </Button>
      {state === "failed" && (
        <p role="alert" className="text-xs text-muted-foreground">
          {t("settings.version.update.copyFailed")}
        </p>
      )}
    </div>
  );
}

export function UpdateInstructionsDialog({
  releaseTag,
  open,
  onOpenChange,
}: {
  releaseTag: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const deployment = useDeployment(open);
  const kind = deployment?.kind ?? "unknown";
  const command = deployment ? updateCommand(deployment, releaseTag) : null;

  const notes =
    kind === "docker"
      ? [
          t("settings.version.update.dockerKeeps"),
          t("settings.version.update.dockerUndo"),
          t("settings.version.update.dockerAway"),
          t("settings.version.update.dockerSocket"),
          t("settings.version.update.dockerCompose"),
        ]
      : kind === "kubernetes"
        ? [
            t("settings.version.update.helmBackup"),
            t("settings.version.update.helmKeeps"),
            t("settings.version.update.helmGitops"),
          ]
        : [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {t("settings.version.update.title", { version: releaseTag })}
          </DialogTitle>
          <DialogDescription>
            {!deployment
              ? t("settings.version.update.loading")
              : kind === "docker"
                ? t("settings.version.update.dockerIntro")
                : kind === "kubernetes"
                  ? t("settings.version.update.helmIntro")
                  : t("settings.version.update.otherIntro")}
          </DialogDescription>
        </DialogHeader>

        {command && <Command value={command} />}

        {notes.length > 0 && (
          <ul className="list-disc space-y-1.5 pl-4 text-xs text-muted-foreground">
            {notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        )}

        <Button
          asChild
          variant="outline"
          size="sm"
          className="justify-self-start border-2 border-border"
        >
          <a href={GUIDES[kind]} target="_blank" rel="noreferrer">
            {t("settings.version.update.guide")}
            <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
        </Button>
      </DialogContent>
    </Dialog>
  );
}
