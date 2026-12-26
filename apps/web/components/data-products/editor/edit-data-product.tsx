"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  GitBranch,
  Loader2,
  PackagePlus,
  Plus,
  RefreshCw,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import {
  EMPTY_VISUAL_QUERY_SPEC,
  VisualQuerySpecSchema,
  type VisualQuerySpec,
} from "@workspace/schemas/visual-query";
import {
  Alert,
  AlertDescription,
  Button,
  Input,
  Label,
  Skeleton,
  Textarea,
  ToneBadge,
} from "@workspace/ui/components";
import { DetailBackButton } from "@/components/detail-back-button";
import {
  GovernanceSteps,
  type GovernanceStep,
} from "@/components/governance/governance-steps";
import { PageTitle } from "@/components/page-title";
import { StickyActionToolbar } from "@/components/sticky-action-toolbar";
import { useTranslation } from "@/hooks/use-translation";
import { editPath, portsInOrder } from "@/lib/data-product-paths";
import {
  apiErrorMessage,
  fetchDataProduct,
  publishOutputPort,
  requestInputConsent,
  saveOutputPortDraft,
  updateDataProduct,
  useDataProduct,
  useDataProductInputOptions,
  useDataProductOptions,
  type DataProductDto,
  type DataProductInputOptionDto,
  type DataProductInputPortDto,
  type DataProductOutputPortDto,
  type ExternalPortSpecDto,
  type SavedOutputPortDraftDto,
  type UpdateDataProductDto,
  type WorkflowPortSpecDto,
} from "@/lib/data-products";
import { fetchCatalog, type QueryCatalog } from "@/lib/data-query";
import { createDraftAutosave, type DraftSaveState } from "@/lib/draft-autosave";
import { useNsPath } from "@/lib/ns-path";
import { mainVersion } from "@/lib/product-versions";
import { ClaimProductButton } from "../claim-product-dialog";
import { DataProductLifecycleBadge } from "../data-product-badges";
import { OutputPortInputsList } from "../output-port-cards";
import { OutputPortTabs } from "../output-port-tabs";
import { OutputPreview, useOutputPreview } from "../output-preview";
import { PortWorkflowNote, PublishOnFirstRun } from "../workflow-port";
import {
  describedOf,
  resultContractOf,
  resultDescriptionsOf,
} from "@/components/visual-schema/lib/result-spec";
import { PublishVersionDialog } from "../publish-version-dialog";
import {
  DescriptionField,
  GlossaryTermsField,
  NameAndDomains,
  SqlAddress,
} from "./basics-fields";
import {
  EMPTY_EXTERNAL,
  ExternalTableDesigner,
  externalSpecOf,
  type ExternalDraft,
} from "./external-table-designer";
import { PortDesigner } from "./port-designer";
import { StepCard, StepSection } from "./step-card";
import { TryOutput } from "./try-output";
import {
  resolveDomains,
  resolveGlossaryTerms,
  useDataProductAssistant,
} from "./use-data-product-assistant";
import { usePortDesign } from "./use-port-design";

interface DraftContent {
  spec: VisualQuerySpec;
  sql: string;
  sqlEdited: boolean;
  /** A port that shares a table: which one, and its columns. */
  external?: ExternalPortSpecDto;
  /** A port that waits for its workflow's first run. */
  workflow?: WorkflowPortSpecDto;
}

const NO_SQL = {
  spec: EMPTY_VISUAL_QUERY_SPEC,
  sql: "",
  sqlEdited: false,
} as const;
/** A canvas nobody sees has nothing wrong with it. */
const NO_ERRORS: ReturnType<typeof usePortDesign>["errors"] = [];

/** 409 from saving a draft means a newer one; a retired product is 409 too. */
async function isDraftConflict(error: unknown): Promise<boolean> {
  const response = (error as { response?: Response })?.response;
  if (response?.status !== 409) return false;
  const body = (await response
    .clone()
    .json()
    .catch(() => null)) as {
    code?: string;
  } | null;
  return body?.code === "DRAFT_CHANGED";
}

function detailsOf(product: DataProductDto) {
  return {
    name: product.name,
    domains: product.domains,
    glossaryTerms: product.glossaryTerms,
    description: product.description,
    intendedAudience: product.intendedAudience,
    freshnessTarget: product.slaMetadata?.freshnessTarget ?? "",
    supportChannel: product.slaMetadata?.supportChannel ?? "",
    instructions: product.context.instructions ?? "",
    constraints: (product.context.constraints ?? []).join("\n"),
    tags: product.tags.join(", "),
  };
}
type Details = ReturnType<typeof detailsOf>;

const listOf = (text: string, separator: string) =>
  text
    .split(separator)
    .map((part) => part.trim())
    .filter(Boolean);

/** Only what changed: a colleague may be editing the rest. */
function changesTo(
  product: DataProductDto,
  next: Details,
): UpdateDataProductDto {
  const last = detailsOf(product);
  const changed = (...keys: (keyof Details)[]) =>
    keys.some((key) => JSON.stringify(next[key]) !== JSON.stringify(last[key]));
  return {
    ...(changed("name") ? { name: next.name.trim() } : {}),
    ...(changed("domains") ? { domainIds: next.domains.map((d) => d.id) } : {}),
    ...(changed("glossaryTerms")
      ? { glossaryTermIds: next.glossaryTerms.map((term) => term.id) }
      : {}),
    ...(changed("description") ? { description: next.description.trim() } : {}),
    ...(changed("intendedAudience")
      ? { intendedAudience: next.intendedAudience.trim() }
      : {}),
    ...(changed("freshnessTarget", "supportChannel")
      ? {
          slaMetadata: {
            ...product.slaMetadata,
            freshnessTarget: next.freshnessTarget.trim() || undefined,
            supportChannel: next.supportChannel.trim() || undefined,
          },
        }
      : {}),
    ...(changed("instructions", "constraints")
      ? {
          context: {
            instructions: next.instructions.trim() || undefined,
            constraints: listOf(next.constraints, "\n"),
          },
        }
      : {}),
    ...(changed("tags") ? { tags: listOf(next.tags, ",") } : {}),
  };
}

/**
 * `/data-products/{id}/edit`: the page a product was created on, filled in.
 * Details are saved with a button; the canvas is an output port's draft, kept
 * as it is drawn and live only once it is published.
 */
export function EditDataProduct({
  id,
  portId,
}: {
  id: string;
  portId: string | null;
}) {
  const { data: product, error, setData } = useDataProduct(id);
  const { data: inputOptions, reload: reloadOptions } =
    useDataProductInputOptions(product ? product.id : null);
  const [catalog, setCatalog] = React.useState<QueryCatalog | null>(null);
  const [catalogFailed, setCatalogFailed] = React.useState(false);
  /** Counts up to open the stored draft again, dropping what is on screen. */
  const [opened, setOpened] = React.useState(0);

  const loadCatalog = React.useCallback(() => {
    fetchCatalog()
      .then((next) => {
        setCatalog(next);
        setCatalogFailed(false);
      })
      .catch(() => setCatalogFailed(true));
  }, []);
  React.useEffect(loadCatalog, [loadCatalog]);

  const [details, setDetails] = React.useState<Details | null>(null);
  const loaded = product?.id;
  React.useEffect(() => {
    if (product) setDetails(detailsOf(product));
    // A saved draft or a publish must not reset what is being typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  const port =
    product?.outputPorts.find(
      (p) => p.id === portId || p.portName === portId,
    ) ??
    product?.outputPorts[0] ??
    null;

  if (error) {
    return (
      <div className="space-y-4">
        <DetailBackButton fallbackHref={`/data-products/${id}`} />
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      </div>
    );
  }
  if (!product || !details || (!catalog && !catalogFailed)) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-[60vh] w-full" />
      </div>
    );
  }
  return (
    <Editor
      key={`${port?.id ?? "none"}:${opened}:${catalog ? "ready" : "none"}`}
      product={product}
      port={port}
      details={details}
      onDetails={setDetails}
      catalog={catalog}
      catalogFailed={catalogFailed}
      onRefreshCatalog={() => {
        loadCatalog();
        reloadOptions();
      }}
      inputOptions={inputOptions}
      onInputsChanged={reloadOptions}
      onProduct={setData}
      onReopen={() => {
        // The stored draft first, then the canvas over it.
        void fetchDataProduct(product.id)
          .then((next) => {
            setData(next);
            setOpened((n) => n + 1);
          })
          .catch(async (err) => toast.error(await apiErrorMessage(err)));
      }}
    />
  );
}

function Editor({
  product,
  port,
  details,
  onDetails,
  catalog,
  catalogFailed,
  onRefreshCatalog,
  inputOptions,
  onInputsChanged,
  onProduct,
  onReopen,
}: {
  product: DataProductDto;
  port: DataProductOutputPortDto | null;
  details: Details;
  onDetails: (next: Details) => void;
  catalog: QueryCatalog | null;
  catalogFailed: boolean;
  onRefreshCatalog: () => void;
  inputOptions: ReadonlyMap<string, DataProductInputOptionDto> | null;
  onInputsChanged: () => void;
  onProduct: (product: DataProductDto) => void;
  onReopen: () => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const href = useNsPath();
  const { data: options } = useDataProductOptions(true);
  const canEdit = product.canEdit && product.lifecycleStatus !== "retired";
  const proposed = product.lifecycleStatus === "proposed";
  const productHref = `/data-products/${product.id}`;
  const addPort = () =>
    router.push(href(`/data-products/new?product=${product.id}`));

  // ── Details ───────────────────────────────────────────────────────────────
  const set = <K extends keyof Details>(key: K, value: Details[K]) =>
    onDetails({ ...details, [key]: value });
  const changes = changesTo(product, details);
  const dirty = Object.keys(changes).length > 0;
  const named = Boolean(details.name.trim() && details.domains.length);
  const [busy, setBusy] = React.useState<"details" | "publish" | "ask" | null>(
    null,
  );

  // ── The draft of the port ─────────────────────────────────────────────────
  // A port published from the SQL editor has no draft yet: its SQL is one.
  const [initial] = React.useState(() => {
    const spec = VisualQuerySpecSchema.safeParse(port?.draft?.spec ?? {});
    return {
      spec: spec.success ? spec.data : EMPTY_VISUAL_QUERY_SPEC,
      sql: port?.draft?.sql ?? port?.sqlDefinition ?? "",
      sqlEdited: port?.draft?.sqlEdited ?? Boolean(port?.sqlDefinition),
      version: port?.draft?.version ?? 0,
      inputs: port?.draft?.inputs ?? port?.inputs ?? [],
    };
  });
  const design = usePortDesign(catalog, initial);
  const { spec, typed } = design;

  // ── A port that shares a table ────────────────────────────────────────────
  const sharesTable = product.buildKind !== "live_sql";
  const byWorkflow = port?.workflow ?? null;
  const workflowId = byWorkflow?.id;
  /** Its workflow has not run yet: there is no table to choose columns of. */
  const waitsForRun = byWorkflow !== null && !byWorkflow.hasResult;
  const [table, setTable] = React.useState<ExternalDraft>(() =>
    port?.external
      ? {
          targetAssetId: port.external.targetAssetId,
          columns: port.external.columns,
          transformationUrl: port.external.transformationUrl ?? "",
          linkedAssetId: port.external.linkedAsset?.assetId ?? "",
        }
      : EMPTY_EXTERNAL,
  );
  const [publishOnRun, setPublishOnRun] = React.useState(
    byWorkflow?.publishOnFirstRun ?? false,
  );
  const external = React.useMemo(
    () => (sharesTable && !waitsForRun ? externalSpecOf(table) : null),
    [sharesTable, waitsForRun, table],
  );
  const sql = sharesTable ? "" : design.sql;
  const defined = Boolean(external || sql.trim());
  const errors = sharesTable ? NO_ERRORS : design.errors;

  const [inputs, setInputs] = React.useState<DataProductInputPortDto[]>(
    initial.inputs,
  );
  const shownInputs = React.useRef(inputs);
  shownInputs.current = inputs;
  const [saveState, setSaveState] = React.useState<DraftSaveState>("saved");
  const inputsChanged = React.useRef(onInputsChanged);
  inputsChanged.current = onInputsChanged;
  const portId = port?.id ?? "";
  const [autosave] = React.useState(() =>
    createDraftAutosave<DraftContent, SavedOutputPortDraftDto>({
      version: initial.version,
      save: (content, baseVersion) =>
        saveOutputPortDraft(product.id, portId, { ...content, baseVersion }),
      isConflict: isDraftConflict,
      onState: setSaveState,
      onSaved: (saved) => {
        const ids = (list: DataProductInputPortDto[]) =>
          list
            .map((input) => input.assetId)
            .sort()
            .join();
        // A table used for the first time may have been approved just now.
        if (ids(shownInputs.current) !== ids(saved.inputs)) {
          inputsChanged.current();
        }
        setInputs(saved.inputs);
      },
    }),
  );

  // Opening a draft is not a change: its SQL may read differently for someone
  // who sees other columns. Only a canvas without any SQL yet gets it written.
  const seen = React.useRef({ spec, typed, hasSql: Boolean(initial.sql) });
  React.useEffect(() => {
    if (!canEdit || !portId || sharesTable) return;
    const last = seen.current;
    const changed = last.spec !== spec || last.typed !== typed;
    if (!changed && (last.hasSql || !sql)) return;
    seen.current = { spec, typed, hasSql: true };
    autosave.change({ spec, sql, sqlEdited: typed !== null });
  }, [autosave, canEdit, portId, sharesTable, spec, sql, typed]);

  // The same for a table: what is stored already is not written again.
  const externalKey = external ? JSON.stringify(external) : "";
  const storedTable = React.useRef(externalKey);
  React.useEffect(() => {
    if (!canEdit || !portId || !externalKey) return;
    if (storedTable.current === externalKey) return;
    storedTable.current = externalKey;
    autosave.change({
      ...NO_SQL,
      external: JSON.parse(externalKey) as ExternalPortSpecDto,
    });
  }, [autosave, canEdit, portId, externalKey]);

  // Leaving the page writes what is still waiting.
  React.useEffect(() => () => void autosave.flush(), [autosave]);

  const resultContract = React.useMemo(() => resultContractOf(spec), [spec]);
  const resultDescriptions = React.useMemo(
    () => resultDescriptionsOf(spec),
    [spec],
  );
  const output = useOutputPreview({
    enabled: Boolean(port),
    sql: errors.length > 0 ? "" : sql,
    external,
    productId: product.id,
    existingPortId: port?.id,
    result: resultContract,
  });
  const described = React.useMemo(
    () => describedOf(output.preview),
    [output.preview],
  );

  const waiting = inputs.filter(
    (input) =>
      input.consent.status === "pending" || input.consent.status === "rejected",
  );
  const unasked = inputs.filter(
    (input) => input.consent.status === "pending" && !input.consent.requestedAt,
  );

  const takeProduct = (next: DataProductDto) => {
    onProduct(next);
    const draft = next.outputPorts.find((p) => p.id === portId)?.draft;
    if (draft) setInputs(draft.inputs);
    onInputsChanged();
  };

  // ── Actions ───────────────────────────────────────────────────────────────
  const run = async (
    what: "details" | "publish" | "ask",
    action: () => Promise<void>,
  ) => {
    setBusy(what);
    try {
      await action();
    } catch (err) {
      toast.error(await apiErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };
  const saveDetails = async () => {
    if (!dirty) return;
    const next = await updateDataProduct(product.id, changes);
    onProduct(next);
    onDetails(detailsOf(next));
  };
  const draftIsSaved = async () => {
    if (await autosave.flush()) return true;
    toast.error(t("dataProducts.builder.notSaved"));
    return false;
  };

  /** The port the publish dialog is open for. */
  const [publishing, setPublishing] = React.useState<string | null>(null);
  const publish = () =>
    run("publish", async () => {
      if (!port || !(await draftIsSaved())) return;
      await saveDetails();
      // Someone reads a version already: what becomes of it is their choice.
      if (mainVersion(product)) {
        setPublishing(port.id);
        return;
      }
      const result = await publishOutputPort(product.id, port.id);
      if (result.published) {
        toast.success(
          t("dataProducts.builder.publishedToast", { name: port.sqlName }),
        );
        router.push(href(productHref));
        return;
      }
      takeProduct(result.product);
      toast.info(
        t("dataProducts.builder.waitingToast", {
          tables: result.waitingFor.join(", "),
        }),
      );
    });

  const askForApproval = () =>
    run("ask", async () => {
      if (!(await draftIsSaved())) return;
      takeProduct(
        await requestInputConsent(product.id, {
          assetIds: unasked.map((input) => input.assetId),
        }),
      );
      toast.success(t("dataProducts.builder.askedToast"));
    });

  // ── Canvas chat ───────────────────────────────────────────────────────────
  const detailsRef = React.useRef(details);
  detailsRef.current = details;

  const missingFields = [
    ...(!details.name.trim() ? ["name"] : []),
    ...(details.domains.length === 0 ? ["domains"] : []),
    ...(port && !defined ? [sharesTable ? "table" : "sql"] : []),
  ];

  const assistant = useDataProductAssistant({
    entityId: product.id,
    canEdit,
    values: {
      name: details.name,
      slug: product.slug,
      portName: port?.portName,
      description: details.description,
      domains: details.domains,
      glossaryTerms: details.glossaryTerms,
      sql,
      intendedAudience: details.intendedAudience,
      freshnessTarget: details.freshnessTarget,
      supportChannel: details.supportChannel,
      instructions: details.instructions,
      constraints: details.constraints,
      tags: details.tags,
    },
    missingFields,
    errors: design.errors.map((d) => d.message),
    preview: output.preview,
    options,
    design,
    described,
    onPatchField: async (path, value) => {
      const curr = detailsRef.current;
      const update = <K extends keyof Details>(key: K, nextVal: Details[K]) => {
        const next = { ...curr, [key]: nextVal };
        detailsRef.current = next;
        onDetails(next);
      };
      if (path === "name" && typeof value === "string") {
        update("name", value);
      } else if (path === "description" && typeof value === "string") {
        update("description", value);
      } else if (path === "intendedAudience" && typeof value === "string") {
        update("intendedAudience", value);
      } else if (path === "freshnessTarget" && typeof value === "string") {
        update("freshnessTarget", value);
      } else if (path === "supportChannel" && typeof value === "string") {
        update("supportChannel", value);
      } else if (path === "instructions" && typeof value === "string") {
        update("instructions", value);
      } else if (path === "constraints") {
        update(
          "constraints",
          Array.isArray(value)
            ? value.map(String).join("\n")
            : String(value ?? ""),
        );
      } else if (path === "tags") {
        update(
          "tags",
          Array.isArray(value)
            ? value.map(String).join(", ")
            : String(value ?? ""),
        );
      } else if (path === "domains") {
        const matched = resolveDomains(value, options?.domains ?? []);
        if (matched) update("domains", matched);
      } else if (path === "glossaryTerms") {
        const matched = await resolveGlossaryTerms(value, curr.glossaryTerms);
        if (matched) update("glossaryTerms", matched);
      }
    },
    onSaveDataProduct: async ({ intent }) => {
      if (port && !(await draftIsSaved())) {
        return "Could not save the draft because of a conflict or save error.";
      }
      await saveDetails();
      if (intent === "draft" || !port || proposed) {
        return `Saved details and draft for "${detailsRef.current.name}".`;
      }
      if (mainVersion(product)) {
        setPublishing(port.id);
        return `Saved draft for "${detailsRef.current.name}". Opened the publish version dialog so you can choose how to release this update.`;
      }
      const result = await publishOutputPort(product.id, port.id);
      if (result.published) {
        toast.success(
          t("dataProducts.builder.publishedToast", { name: port.sqlName }),
        );
        router.push(href(productHref));
        return `Published "${port.sqlName}".`;
      }
      takeProduct(result.product);
      return `Saved draft; waiting for upstream owner consent on: ${result.waitingFor.join(", ")}.`;
    },
  });

  // ── Steps ─────────────────────────────────────────────────────────────────
  const field = (
    key: "intendedAudience" | "freshnessTarget" | "supportChannel" | "tags",
    label: string,
    placeholder?: string,
  ) => (
    <div className="space-y-1.5">
      <Label htmlFor={`dp-${key}`}>{label}</Label>
      <Input
        id={`dp-${key}`}
        data-testid={`dp-${key}`}
        value={details[key]}
        disabled={!canEdit}
        placeholder={placeholder}
        onChange={(e) => set(key, e.target.value)}
      />
    </div>
  );
  const area = (
    key: "instructions" | "constraints",
    label: string,
    placeholder: string,
  ) => (
    <div className="space-y-1.5">
      <Label htmlFor={`dp-${key}`}>{label}</Label>
      <Textarea
        id={`dp-${key}`}
        data-testid={`dp-${key}`}
        rows={3}
        value={details[key]}
        disabled={!canEdit}
        placeholder={placeholder}
        onChange={(e) => set(key, e.target.value)}
      />
    </div>
  );

  const portTabs = (active: DataProductOutputPortDto) => (
    <OutputPortTabs
      ports={portsInOrder(product.outputPorts)}
      activeId={active.id}
      onOpen={(next) =>
        router.replace(href(editPath(product, next)), { scroll: false })
      }
    >
      {canEdit && (
        <Button
          size="sm"
          variant="ghost"
          className="h-8"
          onClick={addPort}
          data-testid="dp-builder-add-port"
        >
          <Plus className="mr-1 size-4" aria-hidden />
          {t("dataProducts.ports.addButton")}
        </Button>
      )}
    </OutputPortTabs>
  );

  const steps: GovernanceStep[] = [
    {
      id: "basics",
      title: t("dataProducts.create.basics"),
      description: t("dataProducts.edit.stepBasics"),
      complete: named,
      content: (
        <StepCard
          title={t("dataProducts.create.basics")}
          description={t("dataProducts.edit.basicsDesc")}
        >
          <NameAndDomains
            name={details.name}
            onNameChange={(name) => set("name", name)}
            domains={details.domains}
            onDomainsChange={(domains) => set("domains", domains)}
            options={options}
            disabled={!canEdit}
          />
          <DescriptionField
            value={details.description}
            onChange={(description) => set("description", description)}
            disabled={!canEdit}
          />
          <GlossaryTermsField
            value={details.glossaryTerms}
            onChange={(glossaryTerms) => set("glossaryTerms", glossaryTerms)}
            disabled={!canEdit}
          />
          <SqlAddress sqlName={port?.sqlName ?? `products.${product.slug}`} />
        </StepCard>
      ),
    },
    {
      id: "usage",
      title: t("dataProducts.edit.usage"),
      description: t("dataProducts.edit.stepUsage"),
      complete: Boolean(
        details.intendedAudience.trim() ||
        details.supportChannel.trim() ||
        details.instructions.trim(),
      ),
      content: (
        <StepCard
          title={t("dataProducts.edit.usage")}
          description={t("dataProducts.context.hint")}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {field(
              "intendedAudience",
              t("dataProducts.fields.intendedAudience"),
            )}
            {field(
              "tags",
              t("dataProducts.fields.tags"),
              "finance, executive, revenue",
            )}
            {field(
              "freshnessTarget",
              t("dataProducts.sla.freshnessTarget"),
              "Daily by 07:00 UTC",
            )}
            {field(
              "supportChannel",
              t("dataProducts.sla.supportChannel"),
              "#data-finance",
            )}
            {area(
              "instructions",
              t("dataProducts.context.instructions"),
              t("dataProducts.context.instructionsPlaceholder"),
            )}
            {area(
              "constraints",
              t("dataProducts.context.constraints"),
              t("dataProducts.context.constraintsPlaceholder"),
            )}
          </div>
        </StepCard>
      ),
    },
    {
      id: "design",
      title: t("dataProducts.create.design"),
      description: t("dataProducts.create.stepDesign"),
      complete: Boolean(port && defined && errors.length === 0),
      content: (
        <StepSection
          title={t("dataProducts.create.design")}
          description={t(
            byWorkflow
              ? "dataProducts.workflow.chosenColumns"
              : sharesTable
                ? "dataProducts.external.designDesc"
                : "dataProducts.create.designDesc",
          )}
          actions={
            port && (
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="font-mono text-[10px] text-muted-foreground"
                  data-testid="dp-builder-save-state"
                  data-state={saveState}
                >
                  {canEdit
                    ? t(`dataProducts.builder.save.${saveState}`)
                    : t("dataProducts.builder.readOnly")}
                </span>
              </div>
            )
          }
        >
          {!port ? (
            <div className="flex flex-col items-center gap-3 rounded-[4px] border-2 border-dashed border-border px-6 py-10 text-center">
              <PackagePlus
                className="size-8 text-muted-foreground"
                aria-hidden
              />
              <p className="max-w-sm text-sm text-muted-foreground">
                {t("dataProducts.builder.noPort")}
              </p>
              {canEdit && (
                <Button size="sm" onClick={addPort}>
                  <Plus className="mr-1.5 size-4" aria-hidden />
                  {t("dataProducts.ports.addButton")}
                </Button>
              )}
            </div>
          ) : sharesTable ? (
            <div className="space-y-4">
              <div className="rounded-[4px] border-2 border-border">
                {portTabs(port)}
              </div>
              {byWorkflow && <PortWorkflowNote workflow={byWorkflow} />}
              {waitsForRun ? (
                // Which workflow it is stays with people who may see workflows.
                workflowId && (
                  <PublishOnFirstRun
                    checked={publishOnRun}
                    disabled={!canEdit || proposed}
                    onChange={(on) => {
                      setPublishOnRun(on);
                      autosave.change({
                        ...NO_SQL,
                        workflow: {
                          workflowId,
                          output: byWorkflow.output,
                          publishOnFirstRun: on,
                        },
                      });
                    }}
                  />
                )
              ) : (
                <ExternalTableDesigner
                  fixed={byWorkflow !== null}
                  catalog={catalog}
                  catalogFailed={catalogFailed}
                  onRefreshCatalog={onRefreshCatalog}
                  value={table}
                  onChange={setTable}
                  disabled={!canEdit}
                />
              )}
            </div>
          ) : (
            <PortDesigner
              assistant={assistant}
              described={described}
              header={portTabs(port)}
              design={design}
              catalog={catalog}
              catalogFailed={catalogFailed}
              onRefreshCatalog={onRefreshCatalog}
              canEdit={canEdit}
              about={{
                name: details.name,
                description: details.description,
                productId: product.id,
              }}
              ownSlug={product.slug}
              inputOptions={inputOptions}
              teamName={product.owningGroup?.name ?? null}
              editorPath={`data-product://${port.id}.sql`}
              extraTabs={[
                {
                  value: "inputs",
                  label: t("dataProducts.builder.inputsTab"),
                  icon: <GitBranch className="size-3.5" aria-hidden />,
                  badge:
                    inputs.length > 0 ? (
                      waiting.length > 0 ? (
                        <ToneBadge tone="changed">{inputs.length}</ToneBadge>
                      ) : (
                        <span className="font-mono text-[10px] text-muted-foreground">
                          {inputs.length}
                        </span>
                      )
                    ) : null,
                  testId: "dp-tab-inputs",
                  content: (
                    <div className="h-full overflow-y-auto p-3">
                      <OutputPortInputsList inputs={inputs} />
                    </div>
                  ),
                },
              ]}
            />
          )}
        </StepSection>
      ),
    },
    ...(port
      ? [
          {
            id: "review",
            title: t("dataProducts.create.review"),
            description: t("dataProducts.create.stepReview"),
            complete: Boolean(output.preview?.canPublish),
            content: (
              <StepCard
                title={t("dataProducts.create.review")}
                description={t("dataProducts.create.reviewDesc")}
              >
                {port.isPublished && (
                  <p
                    className="rounded-[4px] border-2 border-border bg-muted/40 px-3 py-2 text-xs"
                    data-testid="dp-edit-version-note"
                  >
                    {t("dataProducts.edit.versionNote", {
                      version: product.currentVersion,
                    })}
                  </p>
                )}
                {defined && errors.length === 0 ? (
                  <>
                    <OutputPreview
                      {...output}
                      descriptions={resultDescriptions}
                    >
                      {inputs.length > 0 && (
                        <OutputPortInputsList inputs={inputs} />
                      )}
                    </OutputPreview>
                    {!sharesTable && <TryOutput sql={sql} />}
                  </>
                ) : (
                  <p className="rounded-[4px] border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
                    {errors.length > 0 && spec.tables.length > 0
                      ? errors.map((d) => d.message).join(" ")
                      : t(
                          waitsForRun
                            ? "dataProducts.workflow.reviewExisting"
                            : "dataProducts.create.nothingYet",
                        )}
                  </p>
                )}
              </StepCard>
            ),
          } satisfies GovernanceStep,
        ]
      : []),
  ];

  const spinner = (what: typeof busy) =>
    busy === what ? (
      <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden />
    ) : undefined;

  return (
    <div data-testid="edit-data-product">
      <div className="mb-6 flex items-start gap-4">
        <DetailBackButton fallbackHref={productHref} />
        <div className="min-w-0 space-y-2">
          <PageTitle record title={product.name} />
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-muted-foreground">
              v{product.currentVersion}
            </span>
            <DataProductLifecycleBadge status={product.lifecycleStatus} />
          </div>
        </div>
      </div>
      <GovernanceSteps
        steps={steps}
        label={t("dataProducts.create.stepsLabel")}
        footer={
          canEdit && (
            <StickyActionToolbar
              onTest={() =>
                void run("details", async () => {
                  await saveDetails();
                  toast.success(t("dataProducts.edit.savedToast"));
                })
              }
              testLabel={
                dirty
                  ? t("dataProducts.edit.saveDetails")
                  : t("dataProducts.edit.detailsSaved")
              }
              testIcon={spinner("details")}
              testTestId="dp-save-details"
              testDisabled={!dirty || !named}
              extraActions={
                proposed ? (
                  product.canClaim ? (
                    <ClaimProductButton
                      product={product}
                      onClaimed={takeProduct}
                    />
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      {t("dataProducts.proposal.waiting")}
                    </span>
                  )
                ) : (
                  unasked.length > 0 && (
                    <Button
                      variant="outline"
                      disabled={busy !== null}
                      onClick={() => void askForApproval()}
                      data-testid="dp-builder-ask"
                    >
                      {spinner("ask") ?? (
                        <Send className="mr-1.5 size-4" aria-hidden />
                      )}
                      {t("dataProducts.builder.ask", { count: unasked.length })}
                    </Button>
                  )
                )
              }
              onSaveAndRun={
                port && !proposed ? () => void publish() : undefined
              }
              saveAndRunLabel={t("dataProducts.edit.publishPort", {
                name: port?.portName ?? "",
              })}
              runIcon={spinner("publish")}
              saveAndRunTestId="dp-builder-publish"
              isBusy={busy !== null}
              saveAndRunDisabled={
                saveState === "conflict" ||
                !named ||
                !defined ||
                errors.length > 0
              }
              hint={
                !named
                  ? t("dataProducts.create.needsName")
                  : errors.length > 0 && spec.tables.length > 0
                    ? errors[0]!.message
                    : waitsForRun
                      ? t("dataProducts.workflow.waiting")
                      : undefined
              }
              notice={
                saveState === "conflict" ? (
                  <Alert variant="destructive">
                    <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                      {t("dataProducts.builder.conflict")}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={onReopen}
                        data-testid="dp-builder-reload"
                      >
                        <RefreshCw className="mr-1.5 size-4" aria-hidden />
                        {t("dataProducts.builder.reload")}
                      </Button>
                    </AlertDescription>
                  </Alert>
                ) : undefined
              }
            />
          )
        }
      />

      <PublishVersionDialog
        product={product}
        portIds={publishing ? [publishing] : undefined}
        open={publishing !== null}
        onOpenChange={(open) => !open && setPublishing(null)}
        onPublished={(updated, published) => {
          if (published) router.push(href(productHref));
          else takeProduct(updated);
        }}
      />
    </div>
  );
}
