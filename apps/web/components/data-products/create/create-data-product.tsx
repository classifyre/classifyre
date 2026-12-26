"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { AddOutputPortDto } from "@workspace/api-client";
import {
  EMPTY_VISUAL_QUERY_SPEC,
  VisualQuerySpecSchema,
} from "@workspace/schemas/visual-query";
import {
  Alert,
  AlertDescription,
  Button,
  Input,
  Label,
  MultiSelect,
  MultiSelectContent,
  MultiSelectItem,
  MultiSelectTrigger,
  MultiSelectValue,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components";
import { DetailBackButton } from "@/components/detail-back-button";
import {
  GovernanceSteps,
  type GovernanceStep,
} from "@/components/governance/governance-steps";
import { PageTitle } from "@/components/page-title";
import { StickyActionToolbar } from "@/components/sticky-action-toolbar";
import { useWorkflowEngines } from "@/components/workflows/runs-on";
import { useCan } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";
import { productPath } from "@/lib/data-product-paths";
import { readDataProductStart } from "@/lib/data-product-start";
import {
  addDataProductGrant,
  addOutputPort,
  apiErrorMessage,
  createDataProduct,
  fetchWorkspaceGroups,
  productSqlName,
  publishDataProductVersion,
  publishOutputPort,
  saveOutputPortDraft,
  sqlWord,
  useDataProduct,
  useDataProductInputOptions,
  useDataProductOptions,
  type DataProductDto,
  type DataProductGlossaryTermDto,
  type DataProductGroupDto,
  type DataProductOutputPortDto,
} from "@/lib/data-products";
import { fetchCatalog, type QueryCatalog } from "@/lib/data-query";
import { useNsPath } from "@/lib/ns-path";
import { portNamesOf } from "@/lib/workflow-ports";
import { OutputPortInputsList } from "../output-port-cards";
import { OutputPreview, useOutputPreview } from "../output-preview";
import {
  describedOf,
  resultContractOf,
  resultDescriptionsOf,
} from "@/components/visual-schema/lib/result-spec";
import {
  DescriptionField,
  GlossaryTermsField,
  NameAndDomains,
  SqlAddress,
} from "../editor/basics-fields";
import { PortDesigner } from "../editor/port-designer";
import {
  EMPTY_EXTERNAL,
  ExternalTableDesigner,
  externalSpecOf,
  type ExternalDraft,
} from "../editor/external-table-designer";
import { StepCard, StepSection } from "../editor/step-card";
import {
  resolveDomains,
  resolveGlossaryTerms,
  useDataProductAssistant,
} from "../editor/use-data-product-assistant";
import { usePortDesign } from "../editor/use-port-design";
import { assistantChatSubject } from "@workspace/schemas/assistant";
import { carryDraftChat } from "@/lib/assistant-chats";
import { randomUuid } from "@/lib/random-uuid";
import { useUrlParams } from "@/lib/url-filters";
import {
  BuildKindChooser,
  buildKindOf,
  isBuildChoice,
  type BuildChoice,
  type BuildKind,
} from "./build-kind-chooser";
import {
  useWorkflowPort,
  WorkflowPortDesigner,
  WorkflowPorts,
} from "./workflow-port-designer";

/** Radix selects cannot hold an empty value. */
const NO_TEAM = "none";

type Intent = "draft" | "publish";

/**
 * `/data-products/new`: start or publish a Data Product, or add an output port
 * to one (`?product=`, opened from the product's own page), with the same
 * stepper as a new source. A new product first asks how it is built
 * (`?kind=`, kept so a reload stays past the question); Query data opens it
 * with its SQL or canvas (`?from=`), which is a live query. Someone without a
 * publishing team proposes the product instead.
 */
export function CreateDataProduct({
  productId: givenProductId = null,
  startId = null,
}: {
  productId?: string | null;
  startId?: string | null;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const href = useNsPath();
  const { data: options, loading: loadingOptions } =
    useDataProductOptions(true);

  const [start] = React.useState(() => readDataProductStart(startId));
  const givenSql =
    start && "sql" in start && typeof start.sql === "string"
      ? start.sql.trim()
      : "";

  const addingPort = Boolean(givenProductId);
  const { searchParams, setParams } = useUrlParams();
  // Asked first for a new product, unless Query data already said: live query.
  const [buildKindChoice, setBuildKindChoice] =
    React.useState<BuildChoice | null>(() => {
      if (start) return "live_sql";
      const kind = searchParams.get("kind");
      return isBuildChoice(kind) ? kind : null;
    });
  const chooseBuildKind = (kind: BuildChoice | null) => {
    setBuildKindChoice(kind);
    setParams({ kind });
  };
  const [name, setName] = React.useState("");
  // This draft's own key: its canvas chat moves along when it is saved.
  const [draftKey] = React.useState(() => randomUuid());
  const [slug, setSlug] = React.useState("");
  const [slugTouched, setSlugTouched] = React.useState(false);
  const [domains, setDomains] = React.useState<DataProductGlossaryTermDto[]>(
    [],
  );
  const [glossaryTerms, setGlossaryTerms] = React.useState<
    DataProductGlossaryTermDto[]
  >([]);
  const [portName, setPortName] = React.useState(givenProductId ? "" : "main");
  const [description, setDescription] = React.useState("");
  const [owningGroupId, setOwningGroupId] = React.useState("");
  const [audience, setAudience] = React.useState<string[]>([]);
  const [externalDraft, setExternalDraft] =
    React.useState<ExternalDraft>(EMPTY_EXTERNAL);
  const [groups, setGroups] = React.useState<DataProductGroupDto[]>([]);
  const [saving, setSaving] = React.useState<Intent | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  // ── The canvas ────────────────────────────────────────────────────────────
  const [catalog, setCatalog] = React.useState<QueryCatalog | null>(null);
  const [catalogFailed, setCatalogFailed] = React.useState(false);
  const loadCatalog = React.useCallback(() => {
    fetchCatalog()
      .then((next) => {
        setCatalog(next);
        setCatalogFailed(false);
      })
      .catch(() => setCatalogFailed(true));
  }, []);
  React.useEffect(loadCatalog, [loadCatalog]);

  const [given] = React.useState(() => {
    const spec = VisualQuerySpecSchema.safeParse(
      start && "spec" in start ? start.spec : {},
    );
    return {
      spec: spec.success ? spec.data : EMPTY_VISUAL_QUERY_SPEC,
      sql: givenSql,
      sqlEdited: Boolean(givenSql),
    };
  });
  const design = usePortDesign(catalog, given);
  const { spec, errors: canvasErrors } = design;

  // ── What the choices mean ─────────────────────────────────────────────────
  const canPublish = Boolean(options?.canPublish && options.groups.length);
  // What the person has not chosen yet: their first team and first product.
  const teamId =
    owningGroupId || (canPublish ? options!.groups[0]!.id : NO_TEAM);
  const proposing = !addingPort && Boolean(options) && teamId === NO_TEAM;
  const targetId = givenProductId ?? "";
  const target = options?.editableProducts.find((p) => p.id === targetId);
  // A product's ports are built one way: a new port follows its product.
  const buildKind: BuildKind = addingPort
    ? ((target?.buildKind as BuildKind | undefined) ?? "live_sql")
    : buildKindOf(buildKindChoice ?? "live_sql");
  const isExternal = buildKind === "external";
  const isWorkflow = buildKind === "workflow";
  const mayBuildWorkflows = useCan("workflow.manage");
  const maySeeWorkflows = useCan("workflow.view");
  const { engines, reload: reloadEngines } = useWorkflowEngines(
    mayBuildWorkflows && !addingPort && buildKindChoice === null,
  );
  // `?workflow=&output=`: an output shared from its workflow's page.
  const [givenWorkflow] = React.useState(() => {
    const workflowId = searchParams.get("workflow");
    return workflowId
      ? { workflowId, output: searchParams.get("output") ?? "" }
      : null;
  });
  const workflowPort = useWorkflowPort({
    enabled: isWorkflow,
    mayBuild: mayBuildWorkflows,
    spark: addingPort ? null : buildKindChoice === "workflow_spark",
    productId: givenProductId,
    productName: addingPort
      ? [target?.name, portName].filter(Boolean).join(" ")
      : name,
    given: givenWorkflow,
  });
  const { data: portsOwner } = useDataProduct(
    isWorkflow ? givenProductId : null,
  );
  /** Several tables are several ports, called like their tables. */
  const portNames = portNamesOf(
    isWorkflow ? workflowPort.tables : [],
    portName,
    portsOwner?.outputPorts.map((one) => one.portName),
  );
  const several = isWorkflow && workflowPort.tables.length > 1;
  const tableDraft = isWorkflow ? workflowPort.external : externalDraft;
  const externalSpec = React.useMemo(
    () =>
      (isExternal || isWorkflow) && tableDraft
        ? externalSpecOf(tableDraft)
        : null,
    [isExternal, isWorkflow, tableDraft],
  );
  /** A workflow has to run before there is anything to look at or publish. */
  const beforeRun = isWorkflow && workflowPort.beforeRun;

  const isLive = buildKind === "live_sql";
  const sql = isLive && canvasErrors.length === 0 ? design.sql.trim() : "";
  const hasDefinition = Boolean(sql || externalSpec);
  const { data: inputOptions, reload: reloadInputOptions } =
    useDataProductInputOptions(addingPort ? targetId || null : undefined);
  const resultContract = React.useMemo(() => resultContractOf(spec), [spec]);
  const resultDescriptions = React.useMemo(
    () => resultDescriptionsOf(spec),
    [spec],
  );
  const output = useOutputPreview({
    enabled: true,
    sql,
    external: externalSpec,
    result: resultContract,
    productId: addingPort ? targetId || undefined : undefined,
    owningGroupId: addingPort
      ? (target?.owningGroupId ?? undefined)
      : proposing || teamId === NO_TEAM
        ? undefined
        : teamId,
  });

  const described = React.useMemo(
    () => describedOf(output.preview),
    [output.preview],
  );

  const sqlName = productSqlName(
    addingPort
      ? (target?.slug ?? "product")
      : slug || sqlWord(name) || "product",
    portName || "main",
  );
  const named = addingPort
    ? Boolean(targetId && (several || portName.trim()))
    : Boolean(name.trim() && domains.length && portName.trim());
  // SQL that an owner still has to agree to is kept as a draft: only SQL that
  // cannot work at all stops the button.
  const sqlReady = several
    ? workflowPort.ready
    : hasDefinition &&
      !output.loading &&
      Boolean(output.preview?.canPublish || output.preview?.needsConsent);

  React.useEffect(() => {
    fetchWorkspaceGroups()
      .then(setGroups)
      .catch(() => setGroups([]));
  }, []);
  const audienceGroups = groups.length > 0 ? groups : (options?.groups ?? []);

  // ── Saving ────────────────────────────────────────────────────────────────
  const submit = async (intent: Intent): Promise<string> => {
    if (saving || !named || !options) {
      return !named
        ? "Cannot save yet: name, at least one domain, and port name are required."
        : "Cannot save right now.";
    }
    setSaving(intent);
    setSubmitError(null);
    let product: DataProductDto;
    let linked: string[] | null = null;
    let ports: AddOutputPortDto[] = [
      {
        portName: sqlWord(portName) || "main",
        displayName: portName.trim(),
        description: description.trim() || undefined,
        ...(isLive ? { spec } : {}),
      },
    ];
    try {
      // The workflow first: the port names it.
      if (isWorkflow) {
        linked = await workflowPort.ensure();
        if (!linked) {
          setSubmitError(t("dataProducts.workflow.storageFailed"));
          setSaving(null);
          return "The storage for its results did not pass the test.";
        }
        const workflowIds = linked;
        ports = workflowPort.tables.map(({ output: table, result }, index) => ({
          portName: portNames[index]!,
          displayName: several ? table : portName.trim(),
          description: (!several && description.trim()) || undefined,
          workflow: {
            workflowId: workflowIds[index]!,
            output: table,
            publishOnFirstRun:
              !result && !proposing && workflowPort.publishOnRun,
          },
          // Published below, once all of them are there and only if asked to.
          publish: false,
        }));
      }
      product = addingPort
        ? await addOutputPort(targetId, ports[0]!)
        : await createDataProduct({
            name: name.trim(),
            slug: sqlWord(slug || name) || undefined,
            domainIds: domains.map((d) => d.id),
            glossaryTermIds: glossaryTerms.length
              ? glossaryTerms.map((term) => term.id)
              : undefined,
            description: description.trim() || undefined,
            owningGroupId: proposing ? undefined : teamId,
            buildKind,
            initialPort: ports[0]!,
          });
    } catch (err) {
      const msg = await apiErrorMessage(err);
      setSubmitError(msg);
      setSaving(null);
      return `Failed to create Data Product: ${msg}`;
    }

    // It exists from here on: what goes wrong now is shown on the product, as
    // trying again would only say that the name is taken.
    const problems: string[] = [];
    const attempt = async (step: () => Promise<void>) => {
      try {
        await step();
      } catch (err) {
        problems.push(await apiErrorMessage(err));
      }
    };
    const findPort = (
      wanted = ports[0]!.portName,
    ): DataProductOutputPortDto | undefined =>
      product.outputPorts.find((p) => p.portName === wanted);
    for (const port of ports.slice(1)) {
      await attempt(async () => {
        product = await addOutputPort(product.id, port);
      });
    }

    if (!addingPort && !proposing) {
      for (const groupId of audience) {
        await attempt(async () => {
          await addDataProductGrant(product.id, {
            groupId,
            role: "data-reader",
          });
        });
      }
    }
    let waitingFor: string[] = [];
    const added = findPort();
    if (several && intent === "publish" && !proposing) {
      // All that a run has built go into one version.
      const portIds = workflowPort.tables.flatMap(({ result }, index) => {
        const port = result ? findPort(portNames[index]) : undefined;
        return port ? [port.id] : [];
      });
      await attempt(async () => {
        if (!portIds.length) return;
        const result = await publishDataProductVersion(product.id, { portIds });
        product = result.product;
        waitingFor = result.waitingFor;
      });
    } else if (
      added &&
      (isLive ? sql || spec.tables.length > 0 : externalSpec)
    ) {
      await attempt(async () => {
        await saveOutputPortDraft(
          product.id,
          added.id,
          externalSpec
            ? {
                spec: {},
                sql: "",
                sqlEdited: false,
                external: externalSpec,
                baseVersion: added.draft?.version ?? 0,
              }
            : {
                spec,
                sql,
                sqlEdited: design.typed !== null,
                baseVersion: added.draft?.version ?? 0,
              },
        );
        if (intent === "publish" && !proposing && hasDefinition) {
          const result = await publishOutputPort(product.id, added.id);
          product = result.product;
          waitingFor = result.waitingFor;
        }
      });
    }

    const saved = findPort();
    if (problems.length > 0) {
      toast.error(
        t("dataProducts.create.savedWithProblems", {
          name: sqlName,
          problems: problems.join(" "),
        }),
      );
    } else {
      toast.success(
        t(
          beforeRun
            ? "dataProducts.workflow.createdToast"
            : proposing
              ? "dataProducts.publish.proposedToast"
              : saved?.isPublished
                ? "dataProducts.publish.createdToast"
                : waitingFor.length > 0
                  ? "dataProducts.publish.waitingToast"
                  : "dataProducts.publish.startedToast",
          { name: saved?.sqlName ?? sqlName },
        ),
      );
    }
    // The draft's chat goes along to the product it became.
    if (!addingPort) {
      carryDraftChat(
        draftKey,
        assistantChatSubject("data-product", product.id),
      );
    }
    if (linked && workflowPort.mode === "new") {
      carryDraftChat(
        `workflow-${draftKey}`,
        assistantChatSubject("workflow-table", linked[0]!),
      );
      // Its code is next: the notebook says which product waits for it.
      router.push(href(`/workflows/${linked[0]!}`));
    } else {
      router.push(href(productPath(product, several ? undefined : saved)));
    }
    if (problems.length > 0) {
      return `Saved ${saved?.sqlName ?? sqlName} with issues: ${problems.join(" ")}`;
    }
    if (waitingFor.length > 0) {
      return `Saved ${saved?.sqlName ?? sqlName} as draft; waiting for upstream owner consent on: ${waitingFor.join(", ")}.`;
    }
    return proposing
      ? `Proposed Data Product "${product.name}" (${product.slug}).`
      : saved?.isPublished
        ? `Published Data Product "${product.name}" at ${saved.sqlName}.`
        : `Saved Data Product "${product.name}" as draft.`;
  };

  // ── Canvas chat ───────────────────────────────────────────────────────────
  const missingFields = [
    ...(!addingPort && !name.trim() ? ["name"] : []),
    ...(!addingPort && domains.length === 0 ? ["domains"] : []),
    ...(!portName.trim() ? ["portName"] : []),
    ...(!proposing && !hasDefinition ? [isLive ? "sql" : "table"] : []),
  ];

  const assistant = useDataProductAssistant({
    entityId: addingPort ? targetId || null : null,
    draftKey,
    canEdit: true,
    values: {
      name,
      slug,
      portName,
      description,
      domains,
      glossaryTerms,
      sql: design.sql,
      owningGroupId: proposing ? "" : teamId,
    },
    missingFields,
    errors: canvasErrors.map((d) => d.message),
    preview: output.preview,
    options,
    design,
    described,
    onPatchField: async (path, value) => {
      if (path === "name" && typeof value === "string") {
        setName(value);
        if (!slugTouched) setSlug(sqlWord(value));
      } else if (path === "slug" && typeof value === "string") {
        setSlugTouched(true);
        setSlug(sqlWord(value));
      } else if (path === "portName" && typeof value === "string") {
        setPortName(sqlWord(value));
      } else if (path === "description" && typeof value === "string") {
        setDescription(value);
      } else if (path === "domains") {
        const matched = resolveDomains(value, options?.domains ?? []);
        if (matched) setDomains(matched);
      } else if (path === "glossaryTerms") {
        const matched = await resolveGlossaryTerms(value, glossaryTerms);
        if (matched) setGlossaryTerms(matched);
      } else if (path === "owningGroupId" && typeof value === "string") {
        setOwningGroupId(value);
      }
    },
    onSaveDataProduct: ({ intent }) => submit(intent),
  });

  // ── Steps ─────────────────────────────────────────────────────────────────
  const portNameField = (
    <div className="space-y-1.5">
      <Label htmlFor="dp-port-name">
        {t("dataProducts.fields.portName")} *
      </Label>
      <Input
        id="dp-port-name"
        data-testid="dp-port-name"
        className="font-mono"
        value={portName}
        placeholder={addingPort ? "monthly_summary" : "main"}
        onChange={(e) => setPortName(sqlWord(e.target.value))}
      />
      <p className="text-[11px] text-muted-foreground">
        {t("dataProducts.create.portNameHint")}
      </p>
    </div>
  );

  const basics = (
    <StepCard
      title={t("dataProducts.create.basics")}
      description={t(
        addingPort
          ? "dataProducts.create.basicsPortDesc"
          : "dataProducts.create.basicsDesc",
      )}
    >
      {!addingPort && (
        <div
          className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[4px] border-2 border-border bg-muted/40 px-3 py-2 text-sm"
          data-testid="dp-kind-chosen"
        >
          <span className="text-muted-foreground">
            {t("dataProducts.external.howBuiltLabel")}
          </span>
          <span className="font-semibold">
            {t(`dataProducts.chooser.${buildKindChoice ?? "live_sql"}.title`)}
          </span>
          {!start && (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="ml-auto h-auto p-0"
              onClick={() => chooseBuildKind(null)}
              data-testid="dp-kind-change"
            >
              {t("dataProducts.chooser.change")}
            </Button>
          )}
        </div>
      )}

      {addingPort ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {target && (
            <div className="space-y-1.5">
              <Label>{t("dataProducts.publish.selectProduct")}</Label>
              <p
                className="flex h-9 items-center truncate rounded-[4px] border-2 border-border bg-muted/40 px-3 text-sm font-medium"
                data-testid="dp-target-product"
              >
                {target.name}
              </p>
            </div>
          )}
          {portNameField}
        </div>
      ) : (
        <NameAndDomains
          name={name}
          onNameChange={(next) => {
            setName(next);
            if (!slugTouched) setSlug(sqlWord(next));
          }}
          domains={domains}
          onDomainsChange={setDomains}
          options={options}
        />
      )}

      <DescriptionField
        value={description}
        onChange={setDescription}
        hint={t("dataProducts.create.descriptionHint")}
      />

      {!addingPort && (
        <GlossaryTermsField value={glossaryTerms} onChange={setGlossaryTerms} />
      )}

      {!addingPort && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="dp-slug">{t("dataProducts.fields.slug")}</Label>
            <Input
              id="dp-slug"
              data-testid="dp-slug"
              className="font-mono"
              value={slug}
              placeholder="revenue_analytics"
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(sqlWord(e.target.value));
              }}
            />
          </div>
          {portNameField}
        </div>
      )}

      <SqlAddress sqlName={sqlName} />

      {!addingPort && (
        <div className="space-y-1.5">
          <Label htmlFor="dp-owning-group">
            {t("dataProducts.fields.owningGroup")}
          </Label>
          <Select
            value={teamId}
            onValueChange={setOwningGroupId}
            disabled={loadingOptions}
          >
            <SelectTrigger
              id="dp-owning-group"
              className="sm:w-1/2"
              data-testid="dp-owning-group"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {canPublish &&
                options?.groups.map((g) => (
                  <SelectItem key={g.id} value={g.id}>
                    {g.name}
                  </SelectItem>
                ))}
              <SelectItem value={NO_TEAM}>
                {t("dataProducts.proposal.noTeam")}
              </SelectItem>
            </SelectContent>
          </Select>
          <p className="text-[11px] text-muted-foreground">
            {t(
              proposing
                ? "dataProducts.proposal.hint"
                : "dataProducts.publish.owningGroupHint",
            )}
          </p>
        </div>
      )}
    </StepCard>
  );

  const designStep = isWorkflow ? (
    <WorkflowPortDesigner
      port={workflowPort}
      portNames={portNames}
      draftKey={`workflow-${draftKey}`}
      catalog={catalog}
      catalogFailed={catalogFailed}
      onRefreshCatalog={loadCatalog}
      canPublish={!proposing}
      disabled={saving !== null}
    />
  ) : isExternal ? (
    <StepSection
      title={t("dataProducts.create.design")}
      description={t("dataProducts.external.designDesc")}
    >
      <ExternalTableDesigner
        catalog={catalog}
        catalogFailed={catalogFailed}
        onRefreshCatalog={loadCatalog}
        value={externalDraft}
        onChange={setExternalDraft}
      />
    </StepSection>
  ) : (
    <StepSection
      title={t("dataProducts.create.design")}
      description={t("dataProducts.create.designDesc")}
    >
      <PortDesigner
        assistant={assistant}
        described={described}
        design={design}
        catalog={catalog}
        catalogFailed={catalogFailed}
        onRefreshCatalog={() => {
          loadCatalog();
          reloadInputOptions();
        }}
        about={{
          name: addingPort ? portName : name,
          description,
          productId: addingPort ? targetId || undefined : undefined,
        }}
        ownSlug={addingPort ? target?.slug : undefined}
        inputOptions={inputOptions}
        teamName={
          options?.groups.find(
            (g) => g.id === (addingPort ? target?.owningGroupId : teamId),
          )?.name ?? null
        }
        editorPath="data-product://new.sql"
      />
    </StepSection>
  );

  const review = (
    <StepCard
      title={t("dataProducts.create.review")}
      description={t("dataProducts.create.reviewDesc")}
    >
      {canvasErrors.length > 0 && spec.tables.length > 0 && (
        <Alert variant="destructive">
          <AlertDescription>
            <ul className="list-disc space-y-1 pl-4 text-xs">
              {canvasErrors.map((d, index) => (
                <li key={`${d.code}-${index}`}>{d.message}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}
      {several ? (
        <WorkflowPorts tables={workflowPort.tables} portNames={portNames} />
      ) : hasDefinition ? (
        <OutputPreview {...output} descriptions={resultDescriptions}>
          {output.preview && output.preview.inputs.length > 0 && (
            <OutputPortInputsList inputs={output.preview.inputs} />
          )}
        </OutputPreview>
      ) : (
        canvasErrors.length === 0 && (
          <p className="rounded-[4px] border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
            {t(
              !beforeRun
                ? "dataProducts.create.nothingYet"
                : workflowPort.mode === "new"
                  ? "dataProducts.workflow.reviewNew"
                  : "dataProducts.workflow.reviewExisting",
            )}
          </p>
        )
      )}
    </StepCard>
  );

  const steps: GovernanceStep[] = [
    {
      id: "basics",
      title: t("dataProducts.create.basics"),
      description: t("dataProducts.create.stepBasics"),
      complete: named,
      content: basics,
    },
    {
      id: "design",
      title: t("dataProducts.create.design"),
      description: t("dataProducts.create.stepDesign"),
      complete: isWorkflow ? workflowPort.ready : hasDefinition,
      content: designStep,
    },
    ...(addingPort || proposing
      ? []
      : [
          {
            id: "access",
            title: t("dataProducts.create.access"),
            description: t("dataProducts.create.stepAccess"),
            complete: audience.length > 0,
            content: (
              <StepCard
                title={t("dataProducts.create.access")}
                description={t("dataProducts.create.accessDesc")}
              >
                <div className="space-y-1.5">
                  <Label>{t("dataProducts.publish.audienceLabel")}</Label>
                  <MultiSelect values={audience} onValuesChange={setAudience}>
                    <MultiSelectTrigger className="w-full">
                      <MultiSelectValue
                        placeholder={t(
                          "dataProducts.publish.audiencePlaceholder",
                        )}
                      />
                    </MultiSelectTrigger>
                    <MultiSelectContent>
                      {audienceGroups.map((g) => (
                        <MultiSelectItem key={g.id} value={g.id}>
                          {g.name}
                        </MultiSelectItem>
                      ))}
                    </MultiSelectContent>
                  </MultiSelect>
                </div>
              </StepCard>
            ),
          } satisfies GovernanceStep,
        ]),
    {
      id: "review",
      title: t("dataProducts.create.review"),
      description: t("dataProducts.create.stepReview"),
      complete:
        proposing || beforeRun
          ? named && (!isWorkflow || workflowPort.ready)
          : named && sqlReady,
      content: review,
    },
  ];

  const spinner = (intent: Intent) =>
    saving === intent ? (
      <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden />
    ) : undefined;

  return (
    <div data-testid="create-data-product">
      <div className="mb-6 flex items-start gap-4">
        <DetailBackButton
          fallbackHref={
            givenProductId
              ? `/data-products/${givenProductId}`
              : "/data-products"
          }
        />
        <PageTitle
          title={t(
            addingPort
              ? "dataProducts.ports.addTitle"
              : proposing
                ? "dataProducts.proposal.proposeProduct"
                : "dataProducts.actions.newProduct",
          )}
          description={t("dataProducts.create.subtitle")}
        />
      </div>
      {!addingPort && buildKindChoice === null ? (
        <BuildKindChooser
          sparkEngines={engines?.length ?? null}
          onEngineAdded={reloadEngines}
          maySeeWorkflows={maySeeWorkflows}
          mayBuildWorkflows={mayBuildWorkflows}
          onChoose={chooseBuildKind}
        />
      ) : (
        <GovernanceSteps
          steps={steps}
          label={t("dataProducts.create.stepsLabel")}
          footer={
            <StickyActionToolbar
              onTest={
                proposing || beforeRun ? undefined : () => void submit("draft")
              }
              testLabel={t("dataProducts.create.saveDraft")}
              testIcon={spinner("draft")}
              testTestId="dp-save-draft"
              onSaveAndRun={() => void submit(beforeRun ? "draft" : "publish")}
              saveAndRunLabel={t(
                beforeRun && !proposing
                  ? workflowPort.mode === "new"
                    ? "dataProducts.workflow.createBoth"
                    : "dataProducts.workflow.create"
                  : proposing
                    ? "dataProducts.proposal.propose"
                    : output.preview?.needsConsent
                      ? "dataProducts.publish.askApproval"
                      : addingPort
                        ? "dataProducts.publish.addPort"
                        : "dataProducts.publish.publishButton",
              )}
              runIcon={spinner(beforeRun ? "draft" : "publish")}
              saveAndRunTestId="dp-submit"
              isBusy={saving !== null}
              disabled={!named || !options}
              saveAndRunDisabled={
                beforeRun ? !workflowPort.ready : !proposing && !sqlReady
              }
              hint={
                !named
                  ? t(
                      addingPort
                        ? "dataProducts.create.needsPortName"
                        : "dataProducts.create.needsName",
                    )
                  : beforeRun
                    ? workflowPort.ready
                      ? undefined
                      : t(
                          workflowPort.mode === "existing"
                            ? "dataProducts.workflow.needsWorkflow"
                            : !workflowPort.name.trim()
                              ? "dataProducts.workflow.needsName"
                              : !workflowPort.tables.length ||
                                  !workflowPort.fresh.tablesNamed
                                ? "dataProducts.workflow.needsOutput"
                                : workflowPort.needsEngine
                                  ? "dataProducts.workflow.needsEngine"
                                  : "storage.needed",
                        )
                    : isWorkflow && !several && !externalSpec
                      ? t("dataProducts.external.needsColumns")
                      : !proposing && isExternal && !externalSpec
                        ? t(
                            externalDraft.targetAssetId
                              ? "dataProducts.external.needsColumns"
                              : "dataProducts.external.needsTable",
                          )
                        : !proposing && isLive && !sql
                          ? spec.tables.length === 0
                            ? t("dataProducts.create.needsTables")
                            : canvasErrors.some(
                                  (d) => d.code === "disconnected_table",
                                )
                              ? t("dataProducts.create.needsLinks")
                              : canvasErrors[0]?.message
                          : undefined
              }
              notice={
                submitError ? (
                  <Alert variant="destructive">
                    <AlertDescription>{submitError}</AlertDescription>
                  </Alert>
                ) : undefined
              }
            />
          }
        />
      )}
    </div>
  );
}
