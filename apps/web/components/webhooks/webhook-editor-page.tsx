"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  api,
  type TenantWebhookCreatedDto,
  type TenantWebhookDto,
  type TenantWebhookKind,
  type TenantWebhookOptionsDto,
} from "@workspace/api-client";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  Input,
  Label,
  Spinner,
  Switch,
  Textarea,
} from "@workspace/ui/components";
import { cn } from "@workspace/ui/lib/utils";
import { ArrowLeft, Info, Loader2, ShieldAlert, Webhook } from "lucide-react";
import { toast } from "sonner";
import { StickyActionToolbar } from "@/components/sticky-action-toolbar";
import {
  HorizontalStepperNav,
  VerticalStepperNav,
  type StepperNavItem,
} from "@/components/stepper-nav";
import { WorkspaceMultiSelect } from "@/components/workspace-multi-select";
import {
  useEventSummary,
  WEBHOOKS_PATH,
  webhookPath,
  workspaceCountLabel,
} from "@/components/webhooks/webhook-parts";
import {
  DestinationFields,
  DestinationPicker,
  destinationBody,
  EMPTY_DRAFT,
  missingField,
  useDestinationLabel,
  useFieldLabel,
  type DestinationDraft,
} from "@/components/webhooks/webhook-destinations";
import { SecretReveal } from "@/components/webhooks/webhook-secret";
import { useWebhookBack } from "@/components/webhooks/use-webhook-back";
import { useTranslation } from "@/hooks/use-translation";
import { useLocalePath } from "@/lib/app-path";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { useRouteId } from "@/lib/use-route-id";
import { PageHeading } from "@/components/page-title";

type StepId = "endpoint" | "workspaces" | "events";
const STEP_IDS: StepId[] = ["endpoint", "workspaces", "events"];

/**
 * `/tenant/webhooks/new` and `/tenant/webhooks/<id>/edit`: a webhook on one
 * page, its parts as steps in a vertical stepper (as a source is edited):
 * where it sends (a custom endpoint or a chat app), from which workspaces,
 * which events. Only workspaces where
 * the person may send events are offered, and only events they can see in
 * every chosen one; the API checks the same.
 */
export function WebhookEditorPage({ mode }: { mode: "create" | "edit" }) {
  const { t } = useTranslation();
  const router = useRouter();
  const localePath = useLocalePath();
  const routeId = useRouteId();
  const [options, setOptions] = React.useState<TenantWebhookOptionsDto | null>(
    null,
  );
  const [webhook, setWebhook] = React.useState<TenantWebhookDto | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [created, setCreated] = React.useState<TenantWebhookCreatedDto | null>(
    null,
  );

  const isEdit = mode === "edit";
  const back = useWebhookBack(
    options?.workspaces,
    isEdit && webhook
      ? { href: localePath(webhookPath(webhook.id)), label: webhook.name }
      : { href: localePath(WEBHOOKS_PATH), label: t("webhooks.title") },
  );

  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [nextOptions, nextWebhook] = await Promise.all([
          api.webhooks.tenantWebhooksControllerOptions(),
          isEdit && routeId
            ? api.webhooks.tenantWebhooksControllerGet({ id: routeId })
            : Promise.resolve(null),
        ]);
        if (cancelled) return;
        setOptions(nextOptions);
        setWebhook(nextWebhook);
      } catch (loadError) {
        if (!cancelled) {
          setError(
            await extractApiErrorMessage(loadError, t("webhooks.failedToLoad")),
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isEdit, routeId, t]);

  const header = (
    <>
      <Button variant="ghost" size="sm" asChild className="-ml-2">
        <a href={back.href} data-testid="webhook-back">
          <ArrowLeft className="h-4 w-4" /> {back.label}
        </a>
      </Button>
      <div className="flex items-center gap-3">
        <Webhook className="h-6 w-6" />
        <div>
          <PageHeading>
            {isEdit
              ? t("webhooks.form.editTitle")
              : t("webhooks.form.createTitle")}
          </PageHeading>
          <p className="text-sm text-muted-foreground">
            {t("webhooks.form.desc")}
          </p>
        </div>
      </div>
    </>
  );

  if (created?.secret) {
    return (
      <div
        className="mx-auto w-full max-w-4xl space-y-6 p-4 sm:p-8"
        data-testid="webhook-created"
      >
        {header}
        <SecretReveal
          title={t("webhooks.secret.createdTitle", { name: created.name })}
          secret={created.secret}
        />
        <Button asChild data-testid="webhook-open-created">
          <Link href={back.link(localePath(webhookPath(created.id)))}>
            {t("webhooks.form.openCreated")}
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <div
      className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-8"
      data-testid="webhook-editor"
    >
      {header}
      {error ? (
        <Alert variant="destructive" className="border-destructive/40">
          <ShieldAlert className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : !options || (isEdit && !webhook) ? (
        <Spinner
          size="sm"
          label={t("webhooks.loading")}
          className="min-h-32 justify-center text-sm text-muted-foreground"
        />
      ) : isEdit && webhook && !webhook.canManage ? (
        <Alert className="border-border">
          <ShieldAlert className="h-4 w-4" />
          <AlertDescription>{t("webhooks.form.cannotEdit")}</AlertDescription>
        </Alert>
      ) : !isEdit && !options.canCreate ? (
        <Alert className="border-border">
          <ShieldAlert className="h-4 w-4" />
          <AlertDescription>{t("webhooks.emptyNoRight")}</AlertDescription>
        </Alert>
      ) : (
        <WebhookForm
          options={options}
          webhook={webhook}
          fromWorkspaceSlug={back.workspaceSlug}
          onCancel={() => router.push(back.href)}
          onSaved={(saved) => {
            // Only a custom webhook has a signing secret to copy now.
            if ("secret" in saved && saved.secret) {
              setCreated(saved);
              window.scrollTo({ top: 0 });
            } else {
              toast.success(t("webhooks.saved"));
              router.push(back.link(localePath(webhookPath(saved.id))));
            }
          }}
        />
      )}
    </div>
  );
}

function WebhookForm({
  options,
  webhook,
  fromWorkspaceSlug,
  onCancel,
  onSaved,
}: {
  options: TenantWebhookOptionsDto;
  webhook: TenantWebhookDto | null;
  /** The workspace the person came from: chosen to start with. */
  fromWorkspaceSlug: string | null;
  onCancel: () => void;
  onSaved: (saved: TenantWebhookDto | TenantWebhookCreatedDto) => void;
}) {
  const { t } = useTranslation();
  const summary = useEventSummary(options.categories);
  const manageable = React.useMemo(
    () => options.workspaces.filter((workspace) => workspace.canManage),
    [options.workspaces],
  );
  const [name, setName] = React.useState(webhook?.name ?? "");
  const [description, setDescription] = React.useState(
    webhook?.description ?? "",
  );
  const destinationLabel = useDestinationLabel();
  const fieldLabel = useFieldLabel();
  const [kind, setKind] = React.useState<TenantWebhookKind>(
    webhook?.kind ?? "custom",
  );
  const [url, setUrl] = React.useState(
    webhook?.kind === "custom" ? webhook.url : "",
  );
  // Settings come back as saved; secrets never do: their fields start empty
  // and keep what is stored unless something is typed in.
  const [draft, setDraft] = React.useState<DestinationDraft>(() =>
    webhook
      ? { settings: { ...webhook.settings }, credentials: {} }
      : EMPTY_DRAFT,
  );
  const destination = options.destinations.find((d) => d.kind === kind);
  const isCustom = kind === "custom";
  const stored = webhook?.credentials ?? [];
  const missing =
    destination && !isCustom ? missingField(destination, draft, stored) : null;
  const targetComplete = isCustom ? Boolean(url.trim()) : !missing;
  // Nothing chosen: all workspaces, later ones too (needs the tenant right).
  const [workspaceIds, setWorkspaceIds] = React.useState<string[]>(() => {
    if (webhook) return webhook.workspaceIds ?? [];
    const from = manageable.find((w) => w.slug === fromWorkspaceSlug);
    return from ? [from.id] : [];
  });
  const [selectors, setSelectors] = React.useState<Set<string>>(
    () => new Set(webhook?.eventTypes ?? []),
  );
  const [enabled, setEnabled] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [activeStep, setActiveStep] = React.useState<StepId>("endpoint");
  const sectionRefs = {
    endpoint: React.useRef<HTMLElement>(null),
    workspaces: React.useRef<HTMLElement>(null),
    events: React.useRef<HTMLElement>(null),
  } satisfies Record<StepId, React.RefObject<HTMLElement | null>>;

  const allWorkspaces = workspaceIds.length === 0;
  const workspacesValid = !allWorkspaces || options.canManageAll;

  // Events the person can see in every chosen workspace.
  const allowed = React.useMemo(() => {
    const chosen = allWorkspaces
      ? manageable
      : manageable.filter((workspace) => workspaceIds.includes(workspace.id));
    if (chosen.length === 0) {
      return new Set(options.eventTypes.map((e) => e.type));
    }
    return new Set(
      options.eventTypes
        .map((event) => event.type)
        .filter((type) =>
          chosen.every((workspace) => workspace.eventTypes.includes(type)),
        ),
    );
  }, [allWorkspaces, manageable, workspaceIds, options.eventTypes]);

  const byCategory = React.useMemo(
    () =>
      options.categories
        .map((category) => ({
          category,
          events: options.eventTypes.filter(
            (event) => event.category === category.id,
          ),
        }))
        .filter((group) => group.events.length > 0),
    [options.categories, options.eventTypes],
  );

  const steps: StepperNavItem<StepId>[] = [
    {
      id: "endpoint",
      title: t("webhooks.form.stepEndpoint"),
      description: t("webhooks.form.stepEndpointDesc"),
      complete: Boolean(name.trim()) && targetComplete,
    },
    {
      id: "workspaces",
      title: t("webhooks.form.workspaces"),
      description: allWorkspaces
        ? t("webhooks.form.allWorkspaces")
        : workspaceCountLabel(t, workspaceIds.length),
      complete: workspacesValid,
    },
    {
      id: "events",
      title: t("webhooks.form.events"),
      description:
        selectors.size > 0
          ? summary([...selectors])
          : t("webhooks.form.stepEventsDesc"),
      complete: selectors.size > 0,
    },
  ];

  React.useEffect(() => {
    const els = STEP_IDS.map((id) => ({
      id,
      el: sectionRefs[id].current,
    })).filter((x): x is { id: StepId; el: HTMLElement } => !!x.el);
    const map = new Map<Element, StepId>(els.map(({ id, el }) => [el, id]));
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const id = map.get(entry.target);
            if (id) setActiveStep(id);
          }
        }
      },
      { rootMargin: "0px 0px -65% 0px", threshold: 0 },
    );
    els.forEach(({ el }) => observer.observe(el));
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scrollTo = (id: StepId) =>
    sectionRefs[id].current?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });

  const toggle = (selector: string, on: boolean) =>
    setSelectors((current) => {
      const next = new Set(current);
      if (on) next.add(selector);
      else next.delete(selector);
      return next;
    });

  const toggleCategory = (categoryId: string, types: string[], on: boolean) =>
    setSelectors((current) => {
      const next = new Set(current);
      // The whole category replaces its single events.
      for (const type of types) next.delete(type);
      if (on) next.add(`${categoryId}.*`);
      else next.delete(`${categoryId}.*`);
      return next;
    });

  const handleSave = async () => {
    if (!name.trim()) {
      toast.error(t("webhooks.form.nameRequired"));
      scrollTo("endpoint");
      return;
    }
    if (isCustom && !url.trim()) {
      toast.error(t("webhooks.form.urlRequired"));
      scrollTo("endpoint");
      return;
    }
    if (missing) {
      toast.error(
        t("webhooks.destinations.fieldRequired", {
          field: fieldLabel(kind, missing.key),
        }),
      );
      scrollTo("endpoint");
      return;
    }
    if (!workspacesValid) {
      toast.error(t("webhooks.form.workspaceRequired"));
      scrollTo("workspaces");
      return;
    }
    if (selectors.size === 0) {
      toast.error(t("webhooks.form.eventsRequired"));
      scrollTo("events");
      return;
    }
    setSaving(true);
    try {
      const body = {
        name: name.trim(),
        description: description.trim() || null,
        ...(isCustom ? { url: url.trim() } : destinationBody(draft)),
        workspaceIds: allWorkspaces ? null : workspaceIds,
        eventTypes: [...selectors],
      };
      const saved = webhook
        ? await api.webhooks.tenantWebhooksControllerUpdate({
            id: webhook.id,
            updateTenantWebhookDto: body,
          })
        : await api.webhooks.tenantWebhooksControllerCreate({
            createTenantWebhookDto: { ...body, kind, enabled },
          });
      onSaved(saved);
    } catch (saveError) {
      toast.error(
        await extractApiErrorMessage(saveError, t("webhooks.form.saveFailed")),
      );
    } finally {
      setSaving(false);
    }
  };

  const navLabel = t("webhooks.form.navLabel");

  return (
    <div>
      {/* Mobile sticky horizontal nav */}
      <div className="sticky top-0 z-20 -mx-4 mb-6 border-b-2 border-border bg-background/95 px-4 py-2 backdrop-blur-sm md:hidden">
        <HorizontalStepperNav
          steps={steps}
          activeStepId={activeStep}
          onNavigate={scrollTo}
          label={navLabel}
        />
      </div>

      <div className="flex gap-8 lg:gap-12">
        <div className="min-w-0 flex-1 space-y-16 pb-32">
          <section
            ref={sectionRefs.endpoint}
            data-testid="webhook-step-endpoint"
          >
            <StepCard
              title={t("webhooks.form.stepEndpoint")}
              description={t("webhooks.form.stepEndpointDesc")}
            >
              <div className="space-y-1.5">
                <Label>{t("webhooks.destinations.choose")}</Label>
                <DestinationPicker
                  destinations={options.destinations}
                  value={kind}
                  disabled={Boolean(webhook)}
                  onChange={(next) => {
                    setKind(next);
                    setDraft(EMPTY_DRAFT);
                  }}
                />
                {webhook ? (
                  <p className="text-xs text-muted-foreground">
                    {t("webhooks.destinations.fixedKind", {
                      kind: destinationLabel(kind),
                    })}
                  </p>
                ) : null}
              </div>
              <div className="space-y-1.5 sm:max-w-md">
                <Label htmlFor="webhook-name">{t("webhooks.form.name")}</Label>
                <Input
                  id="webhook-name"
                  value={name}
                  maxLength={120}
                  placeholder={t("webhooks.form.namePlaceholder")}
                  onChange={(event) => setName(event.target.value)}
                  data-testid="webhook-name"
                />
              </div>
              {isCustom ? (
                <div className="space-y-1.5">
                  <Label htmlFor="webhook-url">{t("webhooks.form.url")}</Label>
                  <Input
                    id="webhook-url"
                    value={url}
                    maxLength={2048}
                    placeholder="https://hooks.example.com/classifyre"
                    onChange={(event) => setUrl(event.target.value)}
                    className="font-mono text-xs"
                    data-testid="webhook-url"
                  />
                  <p className="text-xs text-muted-foreground">
                    {options.targetPolicy === "public-only"
                      ? t("webhooks.form.policyPublic")
                      : t("webhooks.form.policyPrivate")}
                  </p>
                </div>
              ) : destination ? (
                <DestinationFields
                  destination={destination}
                  draft={draft}
                  onChange={setDraft}
                  stored={stored}
                />
              ) : null}
              <div className="space-y-1.5">
                <Label htmlFor="webhook-description">
                  {t("webhooks.form.description")}
                </Label>
                <Textarea
                  id="webhook-description"
                  value={description}
                  maxLength={500}
                  rows={2}
                  onChange={(event) => setDescription(event.target.value)}
                />
              </div>
              {!webhook ? (
                <label className="flex items-center gap-2 text-sm">
                  <Switch
                    checked={enabled}
                    onCheckedChange={setEnabled}
                    data-testid="webhook-enabled"
                  />
                  {t("webhooks.form.enabled")}
                </label>
              ) : null}
              {!options.publicUrl ? (
                <Alert className="border-border">
                  <Info className="h-4 w-4" />
                  <AlertDescription>
                    {isCustom
                      ? t("webhooks.form.noPublicUrl")
                      : t("webhooks.destinations.noPublicUrl")}
                  </AlertDescription>
                </Alert>
              ) : null}
            </StepCard>
          </section>

          <section
            ref={sectionRefs.workspaces}
            data-testid="webhook-step-workspaces"
          >
            <StepCard
              title={t("webhooks.form.workspaces")}
              description={
                options.canManageAll
                  ? t("webhooks.form.workspacesDescAll")
                  : t("webhooks.form.workspacesDescSome")
              }
            >
              <WorkspaceMultiSelect
                workspaces={manageable}
                value={workspaceIds}
                onChange={setWorkspaceIds}
                placeholder={
                  options.canManageAll
                    ? t("webhooks.form.allWorkspaces")
                    : t("webhooks.form.chooseWorkspaces")
                }
                searchPlaceholder={t("webhooks.form.searchWorkspaces")}
                noMatch={t("webhooks.form.noWorkspaceMatch")}
                testIdPrefix="webhook"
              />
              {allWorkspaces ? (
                options.canManageAll ? (
                  <p
                    className="text-xs text-muted-foreground"
                    data-testid="webhook-all-workspaces-note"
                  >
                    {t("webhooks.form.allWorkspacesHint")}
                  </p>
                ) : (
                  <Alert className="border-border">
                    <Info className="h-4 w-4" />
                    <AlertTitle>
                      {t("webhooks.form.workspaceRequired")}
                    </AlertTitle>
                    <AlertDescription>
                      {t("webhooks.form.allNeedsTenantRight")}
                    </AlertDescription>
                  </Alert>
                )
              ) : null}
              <p className="text-xs text-muted-foreground">
                {t("webhooks.form.workspacesHint")}
              </p>
            </StepCard>
          </section>

          <section ref={sectionRefs.events} data-testid="webhook-step-events">
            <StepCard
              title={t("webhooks.form.events")}
              description={t("webhooks.form.eventsHint")}
            >
              <div
                className="grid gap-3 sm:grid-cols-2"
                data-testid="webhook-event-picker"
              >
                {byCategory.map(({ category, events }) => {
                  const types = events.map((event) => event.type);
                  const wholeAllowed = types.every((type) => allowed.has(type));
                  const whole = selectors.has(`${category.id}.*`);
                  return (
                    <div
                      key={category.id}
                      className="space-y-1.5 rounded-[4px] border-2 border-border p-3"
                    >
                      <label
                        className="flex items-start gap-2 text-sm font-semibold"
                        title={category.description}
                      >
                        <Checkbox
                          checked={whole}
                          disabled={!wholeAllowed && !whole}
                          onCheckedChange={(on) =>
                            toggleCategory(category.id, types, on === true)
                          }
                          data-testid={`webhook-category-${category.id}`}
                        />
                        <span>
                          {category.title}
                          <span className="ml-1 font-mono text-[10px] font-normal text-muted-foreground">
                            {category.id}.*
                          </span>
                        </span>
                      </label>
                      <div className="space-y-1 pl-6">
                        {events.map((event) => {
                          const canPick = allowed.has(event.type);
                          const checked = whole || selectors.has(event.type);
                          return (
                            <label
                              key={event.type}
                              className="flex items-start gap-2 text-xs"
                              title={
                                canPick
                                  ? event.description
                                  : t("webhooks.form.cannotSee")
                              }
                            >
                              <Checkbox
                                checked={checked}
                                disabled={whole || (!canPick && !checked)}
                                onCheckedChange={(on) =>
                                  toggle(event.type, on === true)
                                }
                                data-testid={`webhook-event-${event.type}`}
                              />
                              <span
                                className={cn(
                                  "font-mono",
                                  !canPick &&
                                    "text-muted-foreground line-through",
                                )}
                              >
                                {event.type}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </StepCard>
          </section>

          <StickyActionToolbar
            onCancel={onCancel}
            cancelLabel={t("webhooks.cancel")}
            onSaveAndRun={() => void handleSave()}
            saveAndRunLabel={
              webhook ? t("webhooks.form.save") : t("webhooks.form.create")
            }
            runIcon={
              saving ? <Loader2 className="h-4 w-4 animate-spin" /> : undefined
            }
            hint={
              selectors.size > 0 ? (
                <span data-testid="webhook-summary">
                  {allWorkspaces
                    ? t("webhooks.form.allWorkspaces")
                    : workspaceCountLabel(t, workspaceIds.length)}
                  {" · "}
                  {summary([...selectors])}
                </span>
              ) : undefined
            }
            isBusy={saving}
            saveAndRunTestId="webhook-save"
            className="mt-0"
          />
        </div>

        <aside className="hidden self-start md:sticky md:top-6 md:block md:w-44 lg:w-52">
          <VerticalStepperNav
            steps={steps}
            activeStepId={activeStep}
            onNavigate={scrollTo}
            label={navLabel}
          />
        </aside>
      </div>
    </div>
  );
}

function StepCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="rounded-[6px] border-2 border-border">
      <CardHeader>
        <CardTitle className="uppercase tracking-[0.06em]">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  );
}
