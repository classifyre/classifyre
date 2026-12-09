"use client";

import * as React from "react";
import type {
  TenantWebhookCredentialDto,
  TenantWebhookDestinationDto,
  TenantWebhookDestinationFieldDto,
  TenantWebhookDto,
  TenantWebhookKind,
  TenantWebhookProvider,
} from "@workspace/api-client";
import {
  Alert,
  AlertDescription,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from "@workspace/ui/components";
import {
  simpleIconComponent,
  type SimpleIconComponent,
} from "@workspace/ui/components/simple-icon";
import { cn } from "@workspace/ui/lib/utils";
import { Hash, Info, MessagesSquare, Webhook } from "lucide-react";
import { siDiscord, siTelegram } from "simple-icons";
import { useTranslation } from "@/hooks/use-translation";
import type { TranslationKey } from "@/i18n";

/**
 * Where a webhook sends (API: destinations/registry.ts): a custom endpoint
 * that gets the signed JSON envelope, or a chat app that gets a formatted
 * message. The API lists each kind with its fields (GET options); this file
 * labels them, renders them and builds what is sent back. Secrets are
 * write-only: a stored one shows as its last characters and stays when its
 * field is left empty.
 */

/** Slack and Teams no longer ship a mark in simple-icons. */
const PROVIDER_ICONS: Record<TenantWebhookProvider, SimpleIconComponent> = {
  custom: Webhook,
  slack: Hash,
  microsoft_teams: MessagesSquare,
  telegram: simpleIconComponent(siTelegram),
  discord: simpleIconComponent(siDiscord),
};

export function DestinationIcon({
  provider,
  className,
}: {
  provider: TenantWebhookProvider;
  className?: string;
}) {
  const Icon = PROVIDER_ICONS[provider] ?? PROVIDER_ICONS.custom;
  // Decorative: the label next to it names the app.
  return (
    <span aria-hidden className="inline-flex shrink-0">
      <Icon className={cn("h-4 w-4", className)} />
    </span>
  );
}

/** `Slack app (bot token)`, `Telegram`, `Custom endpoint`. */
export function useDestinationLabel() {
  const { t } = useTranslation();
  return React.useCallback(
    (kind: TenantWebhookKind) =>
      t(`webhooks.destinations.kinds.${kind}` as TranslationKey),
    [t],
  );
}

/** Where a saved webhook sends, as one line: label and target. */
export function DestinationLine({
  webhook: { kind, provider, url },
  className,
}: {
  webhook: Pick<TenantWebhookDto, "kind" | "provider" | "url">;
  className?: string;
}) {
  const label = useDestinationLabel();
  return (
    <span
      className={cn("flex min-w-0 items-center gap-1.5", className)}
      data-testid="webhook-destination"
    >
      <DestinationIcon provider={provider} className="h-3.5 w-3.5" />
      <span className="shrink-0">{label(kind)}</span>
      <span className="truncate font-mono">
        {kind === "custom" ? `POST ${url}` : url}
      </span>
    </span>
  );
}

/** Settings and secrets as the form holds them. */
export interface DestinationDraft {
  settings: Record<string, string | boolean>;
  credentials: Record<string, string>;
}

export const EMPTY_DRAFT: DestinationDraft = { settings: {}, credentials: {} };

const fieldText = (
  draft: DestinationDraft,
  field: TenantWebhookDestinationFieldDto,
): string => {
  const value = field.secret
    ? draft.credentials[field.key]
    : draft.settings[field.key];
  return typeof value === "string" ? value : "";
};

/**
 * The first required field left empty, or null. A secret that is stored
 * already may stay empty: it is kept.
 */
export function missingField(
  destination: TenantWebhookDestinationDto,
  draft: DestinationDraft,
  stored: TenantWebhookCredentialDto[] = [],
): TenantWebhookDestinationFieldDto | null {
  return (
    destination.fields.find(
      (field) =>
        field.required &&
        field.type !== "boolean" &&
        !fieldText(draft, field).trim() &&
        !(field.secret && stored.some((entry) => entry.key === field.key)),
    ) ?? null
  );
}

/**
 * What is sent: every setting, and only the secrets that were typed in (none
 * typed: the stored ones stay as they are).
 */
export function destinationBody(draft: DestinationDraft): {
  settings: DestinationDraft["settings"];
  credentials?: DestinationDraft["credentials"];
} {
  const settings = Object.fromEntries(
    Object.entries(draft.settings).filter(
      ([, value]) => typeof value === "boolean" || value.trim() !== "",
    ),
  );
  const credentials = Object.fromEntries(
    Object.entries(draft.credentials)
      .map(([key, value]) => [key, value.trim()] as const)
      .filter(([, value]) => value !== ""),
  );
  return Object.keys(credentials).length
    ? { settings, credentials }
    : { settings };
}

/** Fields every chat kind has, labelled once rather than per kind. */
const SHARED_FIELDS = new Set(["language"]);

const fieldTextKey = (
  kind: TenantWebhookKind,
  key: string,
  part: "label" | "placeholder" | "hint",
) =>
  (SHARED_FIELDS.has(key)
    ? `webhooks.destinations.shared.${key}.${part}`
    : `webhooks.destinations.fields.${kind}.${key}.${part}`) as TranslationKey;

export function useFieldLabel() {
  const { t } = useTranslation();
  return React.useCallback(
    (kind: TenantWebhookKind, key: string) =>
      t(fieldTextKey(kind, key, "label")),
    [t],
  );
}

/** A `choice` field's value as people read it: `de` → `Deutsch`. */
function useChoiceLabel() {
  const { t } = useTranslation();
  return React.useCallback(
    (key: string, value: string) =>
      t(`webhooks.destinations.choices.${key}.${value}` as TranslationKey),
    [t],
  );
}

/**
 * The apps a webhook can send to, as tiles; Slack then asks which way in.
 * Read-only once the webhook exists: its kind does not change.
 */
export function DestinationPicker({
  destinations,
  value,
  onChange,
  disabled = false,
}: {
  destinations: TenantWebhookDestinationDto[];
  value: TenantWebhookKind;
  onChange: (kind: TenantWebhookKind) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const label = useDestinationLabel();
  const providers = React.useMemo(() => {
    const seen = new Map<
      TenantWebhookProvider,
      TenantWebhookDestinationDto[]
    >();
    for (const destination of destinations) {
      seen.set(destination.provider, [
        ...(seen.get(destination.provider) ?? []),
        destination,
      ]);
    }
    return [...seen.entries()];
  }, [destinations]);
  const provider = destinations.find(
    (destination) => destination.kind === value,
  )?.provider;
  const variants = providers.find(([id]) => id === provider)?.[1] ?? [];

  return (
    <div className="space-y-3">
      <div
        role="radiogroup"
        aria-label={t("webhooks.destinations.choose")}
        className="grid grid-cols-2 gap-2 sm:grid-cols-5"
        data-testid="webhook-destination-picker"
      >
        {providers.map(([id, kinds]) => {
          const Icon = PROVIDER_ICONS[id];
          const selected = id === provider;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={disabled && !selected}
              onClick={() => {
                const first = kinds[0];
                if (!selected && first) onChange(first.kind);
              }}
              className={cn(
                "flex flex-col items-center gap-2 rounded-[4px] border-2 px-3 py-3 text-xs font-semibold transition-colors",
                selected
                  ? "border-foreground bg-foreground text-background"
                  : "border-border hover:bg-muted/30",
                disabled && !selected && "cursor-not-allowed opacity-40",
              )}
              data-testid={`webhook-destination-${id}`}
            >
              <span aria-hidden>
                <Icon className="h-5 w-5" />
              </span>
              {t(`webhooks.destinations.providers.${id}` as TranslationKey)}
            </button>
          );
        })}
      </div>
      {variants.length > 1 ? (
        <div
          role="radiogroup"
          aria-label={t("webhooks.destinations.chooseVariant")}
          className="inline-flex flex-wrap rounded-[4px] border-2 border-border"
        >
          {variants.map((variant) => {
            const selected = variant.kind === value;
            return (
              <button
                key={variant.kind}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={disabled && !selected}
                onClick={() => onChange(variant.kind)}
                className={cn(
                  "px-3 py-1.5 text-xs font-semibold",
                  selected
                    ? "bg-foreground text-background"
                    : "hover:bg-muted/30",
                  disabled && !selected && "cursor-not-allowed opacity-40",
                )}
                data-testid={`webhook-destination-variant-${variant.kind}`}
              >
                {label(variant.kind)}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/** The fields of a chat destination, with how to get each value. */
export function DestinationFields({
  destination,
  draft,
  onChange,
  stored = [],
}: {
  destination: TenantWebhookDestinationDto;
  draft: DestinationDraft;
  onChange: (draft: DestinationDraft) => void;
  /** Secrets already saved: shown as previews, kept when left empty. */
  stored?: TenantWebhookCredentialDto[];
}) {
  const { t } = useTranslation();
  const fieldLabel = useFieldLabel();
  const choiceLabel = useChoiceLabel();
  const kind = destination.kind;
  const text = (key: string, part: "placeholder" | "hint") =>
    t(fieldTextKey(kind, key, part));

  const set = (
    field: TenantWebhookDestinationFieldDto,
    value: string | boolean,
  ) =>
    onChange(
      field.secret
        ? {
            ...draft,
            credentials: { ...draft.credentials, [field.key]: String(value) },
          }
        : { ...draft, settings: { ...draft.settings, [field.key]: value } },
    );

  return (
    <div
      className="space-y-4"
      data-testid={`webhook-destination-fields-${kind}`}
    >
      <Alert className="border-border">
        <Info className="h-4 w-4" />
        <AlertDescription className="whitespace-pre-line text-xs">
          {t(`webhooks.destinations.setup.${kind}` as TranslationKey)}
        </AlertDescription>
      </Alert>
      <div className="grid gap-4 sm:grid-cols-2">
        {destination.fields.map((field) => {
          const id = `webhook-${kind}-${field.key}`;
          const preview = stored.find((entry) => entry.key === field.key);
          if (field.type === "boolean") {
            return (
              <label
                key={field.key}
                className="flex items-start gap-2 text-sm sm:col-span-2"
              >
                <Switch
                  checked={draft.settings[field.key] === true}
                  onCheckedChange={(on) => set(field, on)}
                  data-testid={id}
                />
                <span>
                  {fieldLabel(kind, field.key)}
                  <span className="block text-xs text-muted-foreground">
                    {text(field.key, "hint")}
                  </span>
                </span>
              </label>
            );
          }
          if (field.type === "choice") {
            const current = draft.settings[field.key];
            return (
              <div key={field.key} className="space-y-1.5">
                <Label htmlFor={id}>{fieldLabel(kind, field.key)}</Label>
                <Select
                  value={
                    typeof current === "string" && current
                      ? current
                      : field.options[0]
                  }
                  onValueChange={(value) => set(field, value)}
                >
                  <SelectTrigger id={id} data-testid={id}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {field.options.map((option) => (
                      <SelectItem key={option} value={option}>
                        {choiceLabel(field.key, option)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  {text(field.key, "hint")}
                </p>
              </div>
            );
          }
          const wide = field.type === "url" || field.type === "token";
          return (
            <div
              key={field.key}
              className={cn("space-y-1.5", wide && "sm:col-span-2")}
            >
              <Label htmlFor={id}>
                {fieldLabel(kind, field.key)}
                {field.required ? null : (
                  <span className="ml-1 font-normal text-muted-foreground">
                    {t("webhooks.destinations.optional")}
                  </span>
                )}
              </Label>
              <Input
                id={id}
                type={field.secret ? "password" : "text"}
                autoComplete="off"
                spellCheck={false}
                value={fieldText(draft, field)}
                maxLength={field.maxLength}
                placeholder={
                  preview
                    ? t("webhooks.destinations.keepStored")
                    : text(field.key, "placeholder")
                }
                onChange={(event) => set(field, event.target.value)}
                className={cn(wide && "font-mono text-xs")}
                data-testid={id}
              />
              <p className="text-xs text-muted-foreground">
                {preview
                  ? t("webhooks.destinations.stored", {
                      preview: preview.preview,
                    })
                  : text(field.key, "hint")}
              </p>
            </div>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        {t("webhooks.destinations.secretsNote")}
      </p>
    </div>
  );
}

/**
 * A chat webhook's destination on its page, in place of the signing secret
 * a custom one has: the app, the target, its settings and, for who manages
 * it, the stored secrets as their last characters.
 */
export function WebhookDestinationCard({
  webhook,
}: {
  webhook: TenantWebhookDto;
}) {
  const { t } = useTranslation();
  const label = useDestinationLabel();
  const fieldLabel = useFieldLabel();
  const choiceLabel = useChoiceLabel();
  const settings = Object.entries(webhook.settings ?? {});
  return (
    <Card
      className="panel-card rounded-[6px]"
      data-testid="webhook-destination-card"
    >
      <CardHeader>
        <div className="flex items-center gap-2">
          <DestinationIcon provider={webhook.provider} />
          <CardTitle>{label(webhook.kind)}</CardTitle>
        </div>
        <CardDescription>{t("webhooks.destinations.cardDesc")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <code className="block break-all rounded-[4px] border border-border bg-muted/20 px-2 py-1 font-mono text-xs">
          {webhook.url}
        </code>
        {webhook.canManage ? (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
            {settings.map(([key, value]) => (
              <React.Fragment key={key}>
                <dt className="text-muted-foreground">
                  {fieldLabel(webhook.kind, key)}
                </dt>
                <dd className="break-all font-mono">
                  {typeof value === "boolean"
                    ? value
                      ? t("webhooks.destinations.yes")
                      : t("webhooks.destinations.no")
                    : SHARED_FIELDS.has(key)
                      ? choiceLabel(key, String(value))
                      : String(value)}
                </dd>
              </React.Fragment>
            ))}
            {webhook.credentials.map((entry) => (
              <React.Fragment key={entry.key}>
                <dt className="text-muted-foreground">
                  {fieldLabel(webhook.kind, entry.key)}
                </dt>
                <dd className="font-mono">{entry.preview}</dd>
              </React.Fragment>
            ))}
          </dl>
        ) : (
          <p className="text-xs text-muted-foreground">
            {t("webhooks.destinations.manageOnly")}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
