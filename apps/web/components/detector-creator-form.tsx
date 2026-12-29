"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { ArrowLeft } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { toast } from "sonner";
import { api } from "@workspace/api-client";
import {
  DetectorColumnSensitivityField,
  NO_SENSITIVITY,
} from "@/components/detector-column-sensitivity";
import {
  CodeDetectorTemplates,
  type CodeDetectorTemplate,
} from "@/components/code-detector/code-detector-templates";
import type { TransformerPipelineType } from "@/components/transformer-detector-editor";

const PipelineDetectorEditor = dynamic(() =>
  import("@/components/pipeline-detector-editor").then(
    (m) => m.PipelineDetectorEditor,
  ),
);
const RegexDetectorEditor = dynamic(() =>
  import("@/components/regex-detector-editor").then(
    (m) => m.RegexDetectorEditor,
  ),
);
const LLMDetectorEditor = dynamic(() =>
  import("@/components/llm-detector-editor").then((m) => m.LLMDetectorEditor),
);
const DecisionDetectorEditor = dynamic(() =>
  import("@/components/decision-detector-editor").then(
    (m) => m.DecisionDetectorEditor,
  ),
);
const TagDetectorEditor = dynamic(() =>
  import("@/components/tag-detector-editor").then((m) => m.TagDetectorEditor),
);
const CodeDetectorEditor = dynamic(() =>
  import("@/components/code-detector-editor").then((m) => m.CodeDetectorEditor),
);
const TransformerDetectorEditor = dynamic(() =>
  import("@/components/transformer-detector-editor").then(
    (m) => m.TransformerDetectorEditor,
  ),
);
import { type DetectorExample } from "@/lib/detector-examples-loader";
import { canClassifyColumns, judgesWholeTable } from "@/lib/detector-kind";
import { useTranslation } from "@/hooks/use-translation";
import {
  DetectorTypeSelector,
  type DetectorKind,
} from "@/components/detector-type-selector";
import { TransformerExampleSelector } from "@/components/detector-example-selector";
import { PageHeading } from "@/components/page-title";

// ── Types ────────────────────────────────────────────────────────────────────

export interface DetectorCreatorFormProps {
  embedded?: boolean;
  onCreated?: (detector: { id: string; name: string; key?: string }) => void;
  onCancel?: () => void;
}

type TransformerDetectorKind =
  | "text_classification"
  | "image_classification"
  | "object_detection";

// ── Helpers ──────────────────────────────────────────────────────────────────

const CREATOR_KIND_TO_PIPELINE_TYPE: Record<DetectorKind, string> = {
  gliner2: "GLINER2",
  regex: "REGEX",
  llm: "LLM",
  decision: "DECISION",
  text_classification: "TEXT_CLASSIFICATION",
  image_classification: "IMAGE_CLASSIFICATION",
  object_detection: "OBJECT_DETECTION",
  tag: "TAG",
  custom_detector: "CODE_DETECTOR",
};

function kindToPipelineType(
  kind: TransformerDetectorKind,
): TransformerPipelineType {
  return CREATOR_KIND_TO_PIPELINE_TYPE[kind] as TransformerPipelineType;
}

function isTransformerKind(
  kind: DetectorKind | null,
): kind is TransformerDetectorKind {
  return [
    "text_classification",
    "image_classification",
    "object_detection",
  ].includes(kind ?? "");
}

// ── Component ────────────────────────────────────────────────────────────────

export function DetectorCreatorForm({
  embedded,
  onCreated,
  onCancel,
}: DetectorCreatorFormProps) {
  const { t } = useTranslation();
  const [selectedKind, setSelectedKind] = useState<DetectorKind | null>(null);
  const [examplePhaseComplete, setExamplePhaseComplete] = useState(false);
  const [chosenExample, setChosenExample] = useState<DetectorExample | null>(
    null,
  );
  const [isSaving, setIsSaving] = useState(false);
  const [sensitivity, setSensitivity] = useState(NO_SENSITIVITY);
  // Shown with the editor, so after the example or template step. Pictures
  // have no columns to classify.
  const selectedSchema = selectedKind
    ? { type: CREATOR_KIND_TO_PIPELINE_TYPE[selectedKind] }
    : null;
  const needsExampleStep =
    selectedKind === "text_classification" ||
    selectedKind === "custom_detector";
  const classifiesColumns =
    selectedKind !== null &&
    canClassifyColumns(selectedSchema) &&
    (!needsExampleStep || examplePhaseComplete);
  // A GLiNER detector judges whole tables only when it finds no entities,
  // which is not known yet: its columns can be chosen once it exists.
  const wholeTable =
    selectedKind !== null &&
    selectedKind !== "gliner2" &&
    judgesWholeTable(selectedSchema);
  const [codeTemplate, setCodeTemplate] = useState<CodeDetectorTemplate | null>(
    null,
  );

  const handleCreate = async (payload: {
    name: string;
    key?: string;
    description?: string;
    isActive?: boolean;
    aiProviderConfigId?: string;
    pipelineSchema: Record<string, unknown>;
  }) => {
    try {
      setIsSaving(true);
      const created = await api.createCustomDetector({
        name: payload.name,
        key: payload.key,
        description: payload.description,
        isActive: payload.isActive ?? true,
        aiProviderConfigId: payload.aiProviderConfigId,
        pipelineSchema: payload.pipelineSchema,
        ...(classifiesColumns && sensitivity.level
          ? {
              columnClassification: sensitivity.level,
              classifiedColumns: wholeTable ? sensitivity.columns : [],
            }
          : {}),
      } as any);
      // A code template ships with its test scenarios; they arrive with the
      // detector so the first thing the author can do is run them.
      if (selectedKind === "custom_detector" && codeTemplate) {
        for (const scenario of codeTemplate.testScenarios) {
          await api
            .createTestScenario(created.id, scenario as never)
            .catch(() => undefined);
        }
      }
      toast.success(t("detectors.created"));
      onCreated?.(created);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t("detectors.failedToCreate"),
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleSelectKind = (kind: DetectorKind) => {
    setSelectedKind(kind);
    setExamplePhaseComplete(false);
    setChosenExample(null);
    setCodeTemplate(null);
    setSensitivity(NO_SENSITIVITY);
  };

  const handleBack = () => {
    if (
      (isTransformerKind(selectedKind) || selectedKind === "custom_detector") &&
      examplePhaseComplete
    ) {
      setExamplePhaseComplete(false);
    } else if (selectedKind) {
      setSelectedKind(null);
      setExamplePhaseComplete(false);
      setChosenExample(null);
    } else {
      onCancel?.();
    }
  };

  const backLabel =
    (isTransformerKind(selectedKind) || selectedKind === "custom_detector") &&
    examplePhaseComplete
      ? t("detectors.chooseTemplate")
      : selectedKind
        ? t("detectors.selectType")
        : t("detectors.backToCatalog");

  const subtitle =
    isTransformerKind(selectedKind) && !examplePhaseComplete
      ? t("detectors.chooseTemplateDesc")
      : selectedKind === "gliner2"
        ? "Build a GLiNER2 pipeline detector. Define entities to extract and classification tasks — all run in a single model pass."
        : selectedKind === "regex"
          ? "Build a regex pattern detector. Define precise pattern-matching rules — fast, deterministic, zero ML overhead."
          : selectedKind === "llm"
            ? "Build an AI detector. Write a prompt, define labels and extraction fields, and a configured LLM provider classifies and extracts from content."
            : selectedKind === "decision"
              ? t("detectors.decision.createSubtitle")
            : selectedKind === "custom_detector"
              ? t("detectors.code.createSubtitle")
            : selectedKind === "tag"
              ? "Create a tag. It runs no classification and reads no content — it only names a fact a Custom connector notebook already knows, so that fact becomes a finding. Tags are not selectable on a source; every Custom connector can use every active tag by its key."
            : isTransformerKind(selectedKind)
              ? (() => {
                  const labels: Record<TransformerDetectorKind, string> = {
                    text_classification:
                      "Run a HuggingFace text-classification model. Map predicted labels to priority levels.",
                    image_classification:
                      "Classify images with any HuggingFace vision model. Useful for NSFW, harmful content, and custom labelling.",
                    object_detection:
                      "Detect and locate objects in images with any HuggingFace object-detection model.",
                  };
                  return labels[selectedKind as TransformerDetectorKind];
                })()
              : t("detectors.selectTypeDesc");

  return (
    <div className="space-y-6">
      {/* Header */}
      {!embedded && (
        <div>
          <Button
            variant="outline"
            onClick={handleBack}
            className="mb-4 rounded-[4px] border-2 border-border"
          >
            <ArrowLeft className="mr-2 h-4 w-4" />
            {backLabel}
          </Button>

          <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-muted-foreground mb-0.5">
            {t("detectors.title")}
          </div>
          <PageHeading>
            {t("detectors.addNew")}
          </PageHeading>
          <p className="text-muted-foreground mt-2 max-w-xl">{subtitle}</p>
        </div>
      )}

      {/* Phase 1: type selector */}
      {!selectedKind && <DetectorTypeSelector onSelect={handleSelectKind} />}

      {/* Phase 2a (transformer): example/blank selection */}
      {isTransformerKind(selectedKind) && !examplePhaseComplete && (
        <TransformerExampleSelector
          pipelineType={kindToPipelineType(selectedKind)}
          onStartBlank={() => {
            setChosenExample(null);
            setExamplePhaseComplete(true);
          }}
          onSelectExample={(ex) => {
            setChosenExample(ex);
            setExamplePhaseComplete(true);
          }}
        />
      )}

      {/* Phase 2b (transformer): form pre-filled from example or blank */}
      {isTransformerKind(selectedKind) && examplePhaseComplete && (
        <TransformerDetectorEditor
          pipelineType={kindToPipelineType(selectedKind)}
          mode="create"
          submitLabel={t("detectors.create")}
          isSubmitting={isSaving}
          initialName={
            chosenExample
              ? String(
                  (chosenExample.config as Record<string, unknown>)?.name ?? "",
                )
              : ""
          }
          initialKey={
            chosenExample
              ? String(
                  (chosenExample.config as Record<string, unknown>)
                    ?.custom_detector_key ?? "",
                )
              : ""
          }
          initialDescription={chosenExample?.description ?? ""}
          initialPipelineSchema={
            chosenExample
              ? ((chosenExample.config as Record<string, unknown>)
                  ?.pipeline_schema as Record<string, unknown>)
              : undefined
          }
          onSubmit={handleCreate}
        />
      )}

      {classifiesColumns && (
        <DetectorColumnSensitivityField
          key={selectedKind}
          value={sensitivity}
          onChange={setSensitivity}
          wholeTable={wholeTable}
          disabled={isSaving}
        />
      )}

      {/* Phase 2: GLiNER2 form with stepper */}
      {selectedKind === "gliner2" && (
        <PipelineDetectorEditor
          mode="create"
          submitLabel={t("detectors.create")}
          isSubmitting={isSaving}
          onSubmit={handleCreate}
        />
      )}

      {/* Phase 2: Regex form with stepper */}
      {selectedKind === "regex" && (
        <RegexDetectorEditor
          mode="create"
          submitLabel={t("detectors.create")}
          isSubmitting={isSaving}
          onSubmit={handleCreate}
        />
      )}

      {/* Phase 2: AI (LLM) form with stepper */}
      {selectedKind === "llm" && (
        <LLMDetectorEditor
          mode="create"
          submitLabel={t("detectors.create")}
          isSubmitting={isSaving}
          onSubmit={handleCreate}
        />
      )}

      {/* Phase 2: decision form — a model, then the questions it answers */}
      {selectedKind === "decision" && (
        <DecisionDetectorEditor
          mode="create"
          submitLabel={t("detectors.create")}
          isSubmitting={isSaving}
          onSubmit={handleCreate}
        />
      )}

      {/* Phase 2a (code): pick a template -- each ships with test scenarios */}
      {selectedKind === "custom_detector" && !examplePhaseComplete && (
        <CodeDetectorTemplates
          onPick={(template) => {
            setCodeTemplate(template);
            setExamplePhaseComplete(true);
          }}
        />
      )}

      {/* Phase 2b (code): the notebook editor, pre-filled from the template */}
      {selectedKind === "custom_detector" && examplePhaseComplete && (
        <CodeDetectorEditor
          mode="create"
          submitLabel={t("detectors.create")}
          isSubmitting={isSaving}
          initialName={codeTemplate?.name ?? ""}
          initialKey={codeTemplate?.key ?? ""}
          initialDescription={codeTemplate?.detectorDescription ?? ""}
          initialPipelineSchema={codeTemplate?.pipelineSchema}
          onSubmit={handleCreate}
        />
      )}

      {/* Phase 2: Tag placeholder — one step, no pipeline to configure */}
      {selectedKind === "tag" && (
        <TagDetectorEditor
          mode="create"
          submitLabel={t("detectors.create")}
          isSubmitting={isSaving}
          onSubmit={handleCreate}
        />
      )}
    </div>
  );
}
