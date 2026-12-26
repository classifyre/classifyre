"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@workspace/ui/components";
import { ENGINE_SOURCE_TYPES } from "@workspace/schemas/engine-sources";
import { useTranslation } from "@/hooks/use-translation";
import { EngineForm } from "./engine-form";

/** Sets up a Spark engine without leaving what it is needed for. */
export function AddEngine({
  onAdded,
}: {
  onAdded: (id: string) => void | Promise<void>;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = React.useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="rounded-[4px] border-2"
          data-testid="add-engine"
        >
          <Plus className="mr-1.5 size-4" aria-hidden />
          {t("sources.engine.add")}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-[6px] border-2 border-border sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t("sources.engine.addTitle")}</DialogTitle>
          <DialogDescription>{t("sources.engine.addHint")}</DialogDescription>
        </DialogHeader>
        <EngineForm
          type={ENGINE_SOURCE_TYPES[0]}
          use
          onCancel={() => setOpen(false)}
          onDone={async (id) => {
            await onAdded(id);
            setOpen(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
