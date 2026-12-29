"use client";

import { useState } from "react";
import { Eraser, Loader2, ShieldAlert } from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
  Button,
} from "@workspace/ui/components";
import { cn } from "@workspace/ui/lib/utils";
import { toast } from "sonner";

export type PurgeActionProps = {
  sourceId: string;
  className?: string;
  onPurged?: () => void;
  /** Render only the confirmation dialog, controlled by `open`/`onOpenChange`. */
  hideTrigger?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

type PurgeActionDialogProps = Omit<PurgeActionProps, "sourceId"> & {
  onConfirm: () => Promise<string>;
  formatError: (error: unknown) => Promise<string> | string;
  logLabel: string;
  testIdPrefix: string;
  buttonLabel: string;
  title: string;
  cannotUndo: string;
  permanentTitle: string;
  permanentBody: string;
  confirmLabel: string;
};

export function PurgeActionDialog({
  className,
  onPurged,
  hideTrigger = false,
  open,
  onOpenChange,
  onConfirm,
  formatError,
  logLabel,
  testIdPrefix,
  buttonLabel,
  title,
  cannotUndo,
  permanentTitle,
  permanentBody,
  confirmLabel,
}: PurgeActionDialogProps) {
  const { t } = useTranslation();
  const [isPurging, setIsPurging] = useState(false);

  const handlePurge = async () => {
    try {
      setIsPurging(true);
      const message = await onConfirm();
      toast.success(message);
      onPurged?.();
    } catch (error) {
      console.error(`Failed to ${logLabel}:`, error);
      toast.error(await formatError(error));
    } finally {
      setIsPurging(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      {!hideTrigger && (
        <AlertDialogTrigger asChild>
          <Button
            size="sm"
            variant="outline"
            disabled={isPurging}
            className={cn(
              "rounded-[4px] border-2 border-destructive text-destructive hover:bg-destructive/10",
              className,
            )}
            data-testid={testIdPrefix}
          >
            {isPurging ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Eraser className="h-4 w-4" />
            )}
            {buttonLabel}
          </Button>
        </AlertDialogTrigger>
      )}
      <AlertDialogContent className="rounded-[6px] border-2 border-border">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{cannotUndo}</AlertDialogDescription>
        </AlertDialogHeader>
        <Alert variant="destructive" className="border-destructive/40">
          <ShieldAlert className="h-4 w-4" />
          <AlertTitle>{permanentTitle}</AlertTitle>
          <AlertDescription>{permanentBody}</AlertDescription>
        </Alert>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPurging}>
            {t("common.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={isPurging}
            onClick={handlePurge}
            className="rounded-[4px] border-2 border-border"
            data-testid={`${testIdPrefix}-confirm`}
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
