"use client";

import {
  HorizontalStepperNav,
  VerticalStepperNav,
  type StepperNavItem,
} from "@/components/stepper-nav";
import { useTranslation } from "@/hooks/use-translation";

export type CustomDetectorStepId =
  | "identity"
  | "entities"
  | "classification"
  | "validation"
  | "model"
  | "training";

type AnyStepId = string;

interface StepperNavProps<T extends AnyStepId = AnyStepId> {
  activeStepId: T;
  onNavigate: (id: T) => void;
  /** Override internal steps. Used by the full editor with its own step flow. */
  steps?: StepperNavItem<T>[];
}

function useSteps() {
  const { t } = useTranslation();
  return [
    {
      id: "identity" as CustomDetectorStepId,
      title: t("detectors.stepper.identity"),
      description: t("detectors.stepper.identityDesc"),
    },
    {
      id: "entities" as CustomDetectorStepId,
      title: t("detectors.stepper.entities"),
      description: t("detectors.stepper.entitiesDesc"),
    },
    {
      id: "classification" as CustomDetectorStepId,
      title: t("detectors.stepper.classification"),
      description: t("detectors.stepper.classificationDesc"),
    },
    {
      id: "validation" as CustomDetectorStepId,
      title: t("detectors.stepper.validation"),
      description: t("detectors.stepper.validationDesc"),
    },
    {
      id: "model" as CustomDetectorStepId,
      title: t("detectors.stepper.model"),
      description: t("detectors.stepper.modelDesc"),
    },
    {
      id: "training" as CustomDetectorStepId,
      title: t("detectors.stepper.training"),
      description: t("detectors.stepper.trainingDesc"),
    },
  ];
}

/** The sections of a detector editor, beside them on a desktop. */
export function VerticalCustomDetectorStepperNav<T extends AnyStepId>({
  steps,
  ...nav
}: StepperNavProps<T>) {
  const { t } = useTranslation();
  const own = useSteps() as StepperNavItem<T>[];
  return (
    <VerticalStepperNav
      {...nav}
      steps={steps ?? own}
      label={t("detectors.stepper.label")}
    />
  );
}

/** The same sections as a strip above them on a phone. */
export function HorizontalCustomDetectorStepperNav<T extends AnyStepId>({
  steps,
  ...nav
}: StepperNavProps<T>) {
  const { t } = useTranslation();
  const own = useSteps() as StepperNavItem<T>[];
  return (
    <HorizontalStepperNav
      {...nav}
      steps={steps ?? own}
      label={t("detectors.stepper.label")}
    />
  );
}
