"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Code2, Loader2, Package, Plus, Workflow } from "lucide-react";
import { toast } from "sonner";
import {
  EMPTY_VISUAL_QUERY_SPEC,
  VisualQuerySpecSchema,
} from "@workspace/schemas/visual-query";
import {
  Alert,
  AlertDescription,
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
import { tileActiveClass, tileIdleClass } from "@/components/panel-card";
import { StickyActionToolbar } from "@/components/sticky-action-toolbar";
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
  publishOutputPort,
  saveOutputPortDraft,
  sqlWord,
  useDataProductInputOptions,
  useDataProductOptions,
  type DataProductDto,
  type DataProductGlossaryTermDto,
  type DataProductGroupDto,
  type DataProductOutputPortDto,
} from "@/lib/data-products";
import { fetchCatalog, type QueryCatalog } from "@/lib/data-query";
import { useNsPath } from "@/lib/ns-path";
import { OutputPortInputsList } from "../output-port-cards";
import { OutputPreview, useOutputPreview } from "../output-preview";
import {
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

/** Radix selects cannot hold an empty value. */
const NO_TEAM = "none";

type Intent = "draft" | "publish";

/** `live_sql`: Classifyre runs the SQL. `external`: a table built elsewhere. */
type BuildKind = "live_sql" | "external";

/**
 * `/data-products/new`: start or publish a Data Product, or add an output port
 * to one (`?product=`), on one page with the same stepper as a new source.
 * Query data opens it with its SQL or canvas (`?from=`). Someone without a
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
  const { data: options, loading: loadingOptions } = useDataProductOptions(true);

  const [start] = React.useState(() => readDataProductStart(startId));
  const givenSql =
    start && "sql" in start && typeof start.sql === "string"
      ? start.sql.trim()
      : "";
  const initialName =
    start && "name" in start && typeof start.name === "string"
      ? start.name.trim()
      : "";
  const initialDescription =
    start && "description" in start && typeof start.description === "string"
      ? start.description.trim()
      : "";

  const [addingPort, setAddingPort] = React.useState(Boolean(givenProductId));
  const [name, setName] = React.useState(initialName);
  const [slug, setSlug] = React.useState(initialName ? sqlWord(initialName) : "");
  const [slugTouched, setSlugTouched] = React.useState(false);
  const [domains, setDomains] = React.useState<DataProductGlossaryTermDto[]>([]);
  const [glossaryTerms, setGlossaryTerms] = React.useState<
    DataProductGlossaryTermDto[]
  >([]);
  const [portName, setPortName] = React.useState(givenProductId ? "" : "main");
  const [description, setDescription] = React.useState(initialDescription);
  const [owningGroupId, setOwningGroupId] = React.useState("");
  const [targetProductId, setTargetProductId] = React.useState(
    givenProductId ?? "",
  );
  const [audience, setAudience] = React.useState<string[]>([]);
  const [buildKindChoice, setBuildKind] = React.useState<BuildKind>("live_sql");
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
  const teamId = owningGroupId || (canPublish ? options!.groups[0]!.id : NO_TEAM);
  const proposing = !addingPort && Boolean(options) && teamId === NO_TEAM;
  const targetId = targetProductId || options?.editableProducts[0]?.id || "";
  const target = options?.editableProducts.find((p) => p.id === targetId);
  // A product's ports are built one way: a new port follows its product.
  const buildKind: BuildKind = addingPort
    ? target?.buildKind === "external"
      ? "external"
      : "live_sql"
    : buildKindChoice;
  const isExternal = buildKind === "external";
  const externalSpec = React.useMemo(
    () => (isExternal ? externalSpecOf(externalDraft) : null),
    [isExternal, externalDraft],
  );

  const sql = !isExternal && canvasErrors.length === 0 ? design.sql.trim() : "";
  const hasDefinition = Boolean(sql || externalSpec);
  const { data: inputOptions, reload: reloadInputOptions } =
    useDataProductInputOptions(
      addingPort ? targetId || null : undefined,
    );
  const resultContract = React.useMemo(() => resultContractOf(spec), [spec]);
  const resultDescriptions = React.useMemo(() => resultDescriptionsOf(spec), [spec]);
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
    () => output.preview?.columns.map((c) => ({ name: c.name, type: c.type })) ?? null,
    [output.preview],
  );

  const sqlName = productSqlName(
    addingPort ? (target?.slug ?? "product") : slug || sqlWord(name) || "product",
    portName || "main",
  );
  const named = addingPort
    ? Boolean(targetId && portName.trim())
    : Boolean(name.trim() && domains.length && portName.trim());
  // SQL that an owner still has to agree to is kept as a draft: only SQL that
  // cannot work at all stops the button.
  const sqlReady =
    hasDefinition &&
    !output.loading &&
    Boolean(output.preview?.canPublish || output.preview?.needsConsent);

  React.useEffect(() => {
    fetchWorkspaceGroups()
      .then(setGroups)
      .catch(() => setGroups([]));
  }, []);
  const audienceGroups = groups.length > 0 ? groups : (options?.groups ?? []);

  // Resolve domains & glossary terms handed off by global chat (`start_data_product`).
  const appliedStartDomainsRef = React.useRef(false);
  React.useEffect(() => {
    if (appliedStartDomainsRef.current || !options?.domains.length) return;
    if (start && "domains" in start && Array.isArray(start.domains) && start.domains.length) {
      appliedStartDomainsRef.current = true;
      const matched = resolveDomains(start.domains, options.domains);
      if (matched?.length) setDomains(matched);
    }
  }, [options?.domains, start]);

  const appliedStartTermsRef = React.useRef(false);
  React.useEffect(() => {
    if (appliedStartTermsRef.current) return;
    if (
      start &&
      "glossaryTerms" in start &&
      Array.isArray(start.glossaryTerms) &&
      start.glossaryTerms.length
    ) {
      appliedStartTermsRef.current = true;
      void resolveGlossaryTerms(start.glossaryTerms, []).then((matched) => {
        if (matched?.length) setGlossaryTerms(matched);
      });
    }
  }, [start]);

  // ── Saving ────────────────────────────────────────────────────────────────
  const submit = async (intent: Intent): Promise<string> => {
    if (saving || !named || !options) {
      return !named
        ? "Cannot save yet: name, at least one domain, and port name are required."
        : "Cannot save right now.";
    }
    setSaving(intent);
    setSubmitError(null);
    const port = {
      portName: sqlWord(portName) || "main",
      displayName: portName.trim(),
      description: description.trim() || undefined,
      ...(isExternal ? {} : { spec }),
    };
    let product: DataProductDto;
    try {
      product = addingPort
        ? await addOutputPort(targetId, port)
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
            initialPort: port,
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
    const findPort = (): DataProductOutputPortDto | undefined =>
      product.outputPorts.find((p) => p.portName === port.portName);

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
    if (added && (isExternal ? externalSpec : sql || spec.tables.length > 0)) {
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
          proposing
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
    router.push(href(productPath(product, saved)));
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

  // ── Assistant bridge ──────────────────────────────────────────────────────
  const missingFields = [
    ...(!addingPort && !name.trim() ? ["name"] : []),
    ...(!addingPort && domains.length === 0 ? ["domains"] : []),
    ...(!portName.trim() ? ["portName"] : []),
    ...(!proposing && !hasDefinition ? [isExternal ? "table" : "sql"] : []),
  ];

  useDataProductAssistant({
    contextKey: "data-product.create",
    entityId: addingPort ? targetId || null : null,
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
      <Label htmlFor="dp-port-name">{t("dataProducts.fields.portName")} *</Label>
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
        <div className="space-y-1.5">
          <Label>{t("dataProducts.external.howBuilt")}</Label>
          <div className="grid grid-cols-2 gap-2" role="group">
            {(
              [
                ["live_sql", Code2, "kindLive", "kindLiveHint", "dp-kind-live"],
                [
                  "external",
                  Workflow,
                  "kindExternal",
                  "kindExternalHint",
                  "dp-kind-external",
                ],
              ] as const
            ).map(([value, Icon, label, hint, testId]) => (
              <button
                key={value}
                type="button"
                aria-pressed={buildKind === value}
                onClick={() => setBuildKind(value)}
                className={`cursor-pointer rounded-[4px] border-2 px-3 py-2 text-left text-xs ${
                  buildKind === value ? tileActiveClass : tileIdleClass
                }`}
                data-testid={testId}
              >
                <Icon className="mb-1 size-4" aria-hidden />
                <span className="block font-semibold">
                  {t(`dataProducts.external.${label}`)}
                </span>
                <span className="mt-0.5 block text-[11px] opacity-70">
                  {t(`dataProducts.external.${hint}`)}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {!givenProductId && (options?.editableProducts.length ?? 0) > 0 && (
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              [false, Package, "modeNew", "dp-mode-new"],
              [true, Plus, "modeAddPort", "dp-mode-add-port"],
            ] as const
          ).map(([value, Icon, label, testId]) => (
            <button
              key={label}
              type="button"
              aria-pressed={addingPort === value}
              onClick={() => setAddingPort(value)}
              className={`cursor-pointer rounded-[4px] border-2 px-3 py-2 text-left text-xs font-semibold ${
                addingPort === value ? tileActiveClass : tileIdleClass
              }`}
              data-testid={testId}
            >
              <Icon className="mb-1 size-4" aria-hidden />
              {t(`dataProducts.publish.${label}`)}
            </button>
          ))}
        </div>
      )}

      {addingPort ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {!givenProductId && (
            <div className="space-y-1.5">
              <Label htmlFor="dp-target-product">
                {t("dataProducts.publish.selectProduct")}
              </Label>
              <Select value={targetId} onValueChange={setTargetProductId}>
                <SelectTrigger
                  id="dp-target-product"
                  data-testid="dp-target-product"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(options?.editableProducts ?? []).map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name} ({p.domains.map((d) => d.term).join(", ")})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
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
        <GlossaryTermsField
          value={glossaryTerms}
          onChange={setGlossaryTerms}
        />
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

  const designStep = isExternal ? (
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
      {hasDefinition ? (
        <OutputPreview {...output} descriptions={resultDescriptions}>
          {output.preview && output.preview.inputs.length > 0 && (
            <OutputPortInputsList inputs={output.preview.inputs} />
          )}
        </OutputPreview>
      ) : (
        canvasErrors.length === 0 && (
          <p className="rounded-[4px] border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
            {t("dataProducts.create.nothingYet")}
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
      complete: hasDefinition,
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
                        placeholder={t("dataProducts.publish.audiencePlaceholder")}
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
      complete: proposing ? named : named && sqlReady,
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
      <GovernanceSteps
        steps={steps}
        label={t("dataProducts.create.stepsLabel")}
        footer={
          <StickyActionToolbar
            onTest={proposing ? undefined : () => void submit("draft")}
            testLabel={t("dataProducts.create.saveDraft")}
            testIcon={spinner("draft")}
            testTestId="dp-save-draft"
            onSaveAndRun={() => void submit("publish")}
            saveAndRunLabel={t(
              proposing
                ? "dataProducts.proposal.propose"
                : output.preview?.needsConsent
                  ? "dataProducts.publish.askApproval"
                  : addingPort
                    ? "dataProducts.publish.addPort"
                    : "dataProducts.publish.publishButton",
            )}
            runIcon={spinner("publish")}
            saveAndRunTestId="dp-submit"
            isBusy={saving !== null}
            disabled={!named || !options}
            saveAndRunDisabled={!proposing && !sqlReady}
            hint={
              !named
                ? t(
                    addingPort
                      ? "dataProducts.create.needsPortName"
                      : "dataProducts.create.needsName",
                  )
                : !proposing && isExternal && !externalSpec
                  ? t(
                      externalDraft.targetAssetId
                        ? "dataProducts.external.needsColumns"
                        : "dataProducts.external.needsTable",
                    )
                : !proposing && !sql
                  ? spec.tables.length === 0
                    ? t("dataProducts.create.needsTables")
                    : canvasErrors.some((d) => d.code === "disconnected_table")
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
    </div>
  );
}
