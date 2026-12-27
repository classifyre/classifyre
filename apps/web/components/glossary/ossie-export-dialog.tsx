"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components";
import { FileActions, FilePreview } from "@/components/files/file-preview";
import { useTranslation } from "@/hooks/use-translation";
import {
  listSchemes,
  ossieOntology,
  SemanticApiError,
  semanticErrorMessage,
  type Scheme,
} from "@/lib/semantic-api";

const ALL = "all";

/** The business objects of a scheme as an Apache Ossie ontology. */
export function OssieExportDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const [schemes, setSchemes] = React.useState<Scheme[]>([]);
  const [scheme, setScheme] = React.useState(ALL);
  const [text, setText] = React.useState<string | null>(null);
  const [problem, setProblem] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setScheme(ALL);
    // Without the list there is still "all schemes".
    listSchemes().then(setSchemes, () => setSchemes([]));
  }, [open]);

  React.useEffect(() => {
    if (!open) return;
    let gone = false;
    setText(null);
    setProblem(null);
    ossieOntology(scheme === ALL ? undefined : scheme).then(
      (yaml) => !gone && setText(yaml),
      (error: unknown) => {
        if (gone) return;
        const empty = t("glossary.export.ossieEmpty");
        setProblem(
          error instanceof SemanticApiError && error.status === 409
            ? empty
            : semanticErrorMessage(error, empty),
        );
      },
    );
    return () => {
      gone = true;
    };
  }, [open, scheme, t]);

  const key = schemes.find(({ id }) => id === scheme)?.key ?? "glossary";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="grid-cols-[minmax(0,1fr)] sm:max-w-3xl"
        data-testid="glossary-ossie-dialog"
      >
        <DialogHeader>
          <DialogTitle>{t("glossary.export.ossieTitle")}</DialogTitle>
          <DialogDescription>
            {t("glossary.export.ossieDesc")}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor="ossie-scheme">
            {t("glossary.editor.schemeLabel")}
          </Label>
          <Select value={scheme} onValueChange={setScheme}>
            <SelectTrigger id="ossie-scheme" className="w-auto min-w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t("glossary.allSchemes")}</SelectItem>
              {schemes.map(({ id, name }) => (
                <SelectItem key={id} value={id}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {problem ? (
          <p
            role="status"
            className="rounded-[4px] border-2 border-border p-6 text-sm text-muted-foreground"
          >
            {problem}
          </p>
        ) : (
          <FilePreview text={text} label={`${key}.ontology.yaml`} />
        )}
        <DialogFooter className="sm:flex-wrap">
          <FileActions text={text} fileName={`${key}.ontology.yaml`} />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
