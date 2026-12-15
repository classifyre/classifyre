import * as React from "react";
import {
  Layers,
  Regex,
  Bot,
  Brain,
  Code2,
  Image,
  Scale,
  ScanSearch,
  Tag,
  ArrowRight,
} from "lucide-react";
import { cn } from "../lib/utils";

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

type DetectorKind =
  | "gliner2"
  | "regex"
  | "llm"
  | "decision"
  | "text_classification"
  | "image_classification"
  | "object_detection"
  | "custom_detector"
  | "tag";

const DETECTOR_ICONS: Record<
  DetectorKind,
  React.ComponentType<{ className?: string }>
> = {
  gliner2: Layers,
  regex: Regex,
  llm: Bot,
  decision: Scale,
  text_classification: Brain,
  image_classification: Image,
  object_detection: ScanSearch,
  custom_detector: Code2,
  tag: Tag,
};

const DETECTOR_DATA: Record<
  DetectorKind,
  {
    title: string;
    tagline: string;
    description: string;
    tags: string[];
    slug: string;
  }
> = {
  gliner2: {
    title: "GLiNER2 Extraction",
    tagline: "Exact facts from text, on your own CPU",
    description:
      "Name the facts you want (parties, dates, amounts, any concept) and the categories to sort text into. A small model reads each document once on the scan's CPU and returns the exact words with their position. No training data, no API key, no text leaves your infrastructure.",
    tags: ["Entities", "Classification", "Runs locally"],
    slug: "gliner2",
  },
  regex: {
    title: "Regex Patterns",
    tagline: "Deterministic pattern matching",
    description:
      "Define precise pattern-matching rules using regular expressions. Fast, deterministic, zero ML overhead. Perfect for codes, IDs, and structured formats like IBANs or order numbers.",
    tags: ["Pattern matching", "No ML", "Deterministic"],
    slug: "regex",
  },
  llm: {
    title: "AI Detector",
    tagline: "Prompt-driven detection",
    description:
      "Use a large language model with a natural-language prompt to classify content and extract structured fields. Best for nuanced, context-dependent detection where examples and rules are hard to define explicitly.",
    tags: ["Prompt-based", "Classification", "Extraction"],
    slug: "llm",
  },
  decision: {
    title: "Decision detector",
    tagline: "Typed questions, answered with probabilities",
    description:
      "Ask a decision model yes/no, pick-one and scale questions about your content. It answers each with a probability instead of text, and every answer becomes a finding with your label and priority. Works with TypeSafe Jev, OpenAI Decisions, Cloudflare Clef and self-hosted System One models.",
    tags: ["System One", "Decisions API", "Probabilities"],
    slug: "decision",
  },
  text_classification: {
    title: "Text Classification",
    tagline: "Fine-tuned HuggingFace classifier",
    description:
      "Run any HuggingFace text-classification model. Map predicted labels to severity levels. Ideal for spam detection, toxicity, sentiment, and custom topic classifiers.",
    tags: ["Classification", "Confidence threshold", "Severity map"],
    slug: "text-classification",
  },
  image_classification: {
    title: "Image Classification",
    tagline: "Label images using a vision model",
    description:
      "Classify images with any HuggingFace vision model. Useful for NSFW detection, harmful content filtering, and custom image category labelling.",
    tags: ["Vision", "NSFW", "Harmful content"],
    slug: "image-classification",
  },
  object_detection: {
    title: "Object Detection",
    tagline: "Locate and label objects in images",
    description:
      "Run any HuggingFace object-detection model on images. Findings include bounding boxes, confidence scores, and label-based severity mapping.",
    tags: ["Bounding boxes", "Object labels", "Severity map"],
    slug: "object-detection",
  },
  custom_detector: {
    title: "Code detector",
    tagline: "Rules and checks in Python",
    description:
      "A notebook that defines detect(asset, ctx) and yields findings. For checks a pattern or a model cannot express: totals that must add up, list screening, co-occurrence of other findings, checksummed IDs, your own model.",
    tags: ["Python", "Rows & metadata", "Tests"],
    slug: "code",
  },
  tag: {
    title: "Tag",
    tagline: "Manual, no classification",
    description:
      'A placeholder for a fact you already know. It runs nothing and reads no content: a Custom connector notebook applies it by key with Asset(tags={"key": "value"}), and the value becomes a finding. Use it when the source system already has the answer and a classifier could only re-derive it less reliably.',
    tags: ["Manual", "Custom sources", "No model"],
    slug: "tag",
  },
};

const GENERAL_KINDS: DetectorKind[] = ["gliner2", "regex", "llm", "decision"];
const TRANSFORMER_KINDS: DetectorKind[] = [
  "text_classification",
  "image_classification",
  "object_detection",
];
// Code detectors run the author's Python rather than a model or a pattern.
const CODE_KINDS: DetectorKind[] = ["custom_detector"];
// Its own group on purpose: a tag is not an engine, and sitting it beside the
// six that are invites picking it for an ordinary source.
const MANUAL_KINDS: DetectorKind[] = ["tag"];

// ---------------------------------------------------------------------------
// Card
// ---------------------------------------------------------------------------

function DetectorMethodCard({
  kind,
  href,
  variant,
}: {
  kind: DetectorKind;
  href?: string;
  variant: "marketing" | "reference";
}) {
  const Icon = DETECTOR_ICONS[kind];
  const data = DETECTOR_DATA[kind];
  const isVisual =
    kind === "image_classification" || kind === "object_detection";

  const inner = (
    <>
      {/* Visual badge */}
      {isVisual && (
        <span className="absolute right-4 top-4 rounded-[3px] border border-border bg-background px-1.5 py-0.5 text-[10px] font-mono uppercase tracking-[0.08em] text-muted-foreground">
          Visual
        </span>
      )}

      {/* Icon */}
      <div
        className={cn(
          "mb-4 flex h-9 w-9 items-center justify-center rounded-[4px] border-2",
          "border-border bg-accent ",
          href && "transition-shadow",
        )}
      >
        <Icon className="h-4 w-4 text-accent-foreground" />
      </div>

      {/* Title + tagline */}
      <div className="mb-2">
        <div className="font-serif text-base font-black uppercase tracking-[0.06em] leading-tight">
          {data.title}
        </div>
        <div className="mt-0.5 text-[10px] font-mono uppercase tracking-[0.08em] text-muted-foreground">
          {data.tagline}
        </div>
      </div>

      {/* Description */}
      <p className="mb-4 text-sm text-muted-foreground leading-relaxed">
        {data.description}
      </p>

      {/* Tags */}
      <div className="mt-auto flex flex-wrap gap-1">
        {data.tags.map((tag) => (
          <span
            key={tag}
            className="rounded-[3px] border border-border/30 bg-foreground/5 px-1.5 py-0.5 text-[10px] font-mono text-foreground"
          >
            {tag}
          </span>
        ))}
      </div>

      {/* CTA arrow for marketing variant with link */}
      {variant === "marketing" && href && (
        <div className="mt-4 self-end">
          <span className="inline-flex items-center gap-1 rounded-[4px] border-2 border-border bg-accent px-3 py-1 text-[11px] font-mono font-bold uppercase tracking-[0.08em] text-accent-foreground transition-shadow">
            Learn more <ArrowRight className="h-3 w-3" />
          </span>
        </div>
      )}
    </>
  );

  const baseClass = cn(
    "group relative flex flex-col items-start rounded-[6px] border-2 p-5 text-left transition-all bg-background",
    href
      ? "border-border hover:-translate-y-0.5 cursor-pointer no-underline text-foreground"
      : "border-border",
  );

  if (href) {
    return (
      <a href={href} className={baseClass}>
        {inner}
      </a>
    );
  }

  return <div className={baseClass}>{inner}</div>;
}

// ---------------------------------------------------------------------------
// Grid
// ---------------------------------------------------------------------------

export type CustomDetectorTypesGridProps = {
  /**
   * Base URL for card links. Card href = `{hrefBase}{slug}/`.
   * When omitted cards are non-interactive.
   */
  hrefBase?: string;
  /**
   * marketing — larger cards with a "Learn more" CTA button
   * reference — compact, links but no extra CTA chrome
   */
  variant?: "marketing" | "reference";
};

export function CustomDetectorTypesGrid({
  hrefBase,
  variant = "reference",
}: CustomDetectorTypesGridProps) {
  const makeHref = (slug: string) =>
    // Trailing slash: the docs sites serve every page as a directory.
    hrefBase ? `${hrefBase.replace(/\/$/, "")}/${slug}/` : undefined;

  return (
    <div className="space-y-6">
      {/* General group */}
      <div className="grid gap-4 sm:grid-cols-2">
        {GENERAL_KINDS.map((kind) => (
          <DetectorMethodCard
            key={kind}
            kind={kind}
            href={makeHref(DETECTOR_DATA[kind].slug)}
            variant={variant}
          />
        ))}
      </div>

      {/* HuggingFace Transformers group */}
      <div>
        <div className="mb-3 flex items-center gap-3">
          <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-muted-foreground">
            HuggingFace Transformers
          </div>
          <div className="flex-1 border-t border-border" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {TRANSFORMER_KINDS.map((kind) => (
            <DetectorMethodCard
              key={kind}
              kind={kind}
              href={makeHref(DETECTOR_DATA[kind].slug)}
              variant={variant}
            />
          ))}
        </div>
      </div>

      {/* Code group — the author's Python */}
      <div>
        <div className="mb-3 flex items-center gap-3">
          <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-muted-foreground">
            Code
          </div>
          <div className="flex-1 border-t border-border" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {CODE_KINDS.map((kind) => (
            <DetectorMethodCard
              key={kind}
              kind={kind}
              href={makeHref(DETECTOR_DATA[kind].slug)}
              variant={variant}
            />
          ))}
        </div>
      </div>

      {/* Manual group — not an engine */}
      <div>
        <div className="mb-3 flex items-center gap-3">
          <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-muted-foreground">
            Manual
          </div>
          <div className="flex-1 border-t border-border" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {MANUAL_KINDS.map((kind) => (
            <DetectorMethodCard
              key={kind}
              kind={kind}
              href={makeHref(DETECTOR_DATA[kind].slug)}
              variant={variant}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
