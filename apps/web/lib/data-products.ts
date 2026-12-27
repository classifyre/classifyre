"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@workspace/api-client";
import type {
  AddOutputPortDto,
  BlockDataProductInputDto,
  ClaimDataProductDto,
  ConsumingDataProductUseDto,
  CreateDataProductAccessRequestDto,
  CreateDataProductDto,
  CreateDataProductGrantDto,
  DataProductAccessRequestDto,
  DataProductConsentRequestDto,
  DataProductConsentUsageDto,
  DataProductSunsetDto,
  DataProductCertificationDto,
  DataProductHealthCauseDto,
  DataProductConsumersDto,
  DataProductDto,
  DataProductGlossaryTermDto,
  DataProductGrantDto,
  DataProductGroupDto,
  DataProductInputConsentDto,
  DataProductInputOptionDto,
  DataProductInputPortDto,
  DataProductInputSuggestionDto,
  DataProductInputSuggestionReasonDto,
  DataProductInputSuggestionsDto,
  DataProductOptionsDto,
  DataProductOutputPortDto,
  DataProductPendingDecisionsDto,
  DataProductSummaryDto,
  DataProductUsageDto,
  DataProductVersionDto,
  DataProductVersionPortDto,
  DecideDataProductAccessRequestDto,
  DecideInputConsentDto,
  ExternalPortSpecDto,
  WorkflowPortSpecDto,
  ExternalPortViewDto,
  ExternalTargetColumnDto,
  ExternalTargetDto,
  ImportOdpsDto,
  ImportOdpsResultDto,
  MakeMainVersionDto,
  NextVersionDto,
  NextVersionPortDto,
  OdpsExportDto,
  OssieExportDto,
  OssieFileDto,
  OssieFormat,
  OssieLeftOutDto,
  OutputPortPreviewDto,
  PreviewOutputPortDto,
  PublishDataProductVersionDto,
  PublishOutputPortResultDto,
  ResultContractColumnDto,
  RequestInputConsentDto,
  SavedOutputPortDraftDto,
  SaveOutputPortDraftDto,
  SuggestDataProductInputsDto,
  TransitionDataProductLifecycleDto,
  UpdateDataProductDto,
  UpdateOutputPortDto,
} from "@workspace/api-client";

export type {
  AddOutputPortDto,
  BlockDataProductInputDto,
  ClaimDataProductDto,
  ConsumingDataProductUseDto,
  CreateDataProductAccessRequestDto,
  CreateDataProductDto,
  CreateDataProductGrantDto,
  DataProductAccessRequestDto,
  DataProductConsentRequestDto,
  DataProductConsentUsageDto,
  DataProductSunsetDto,
  DataProductCertificationDto,
  DataProductHealthCauseDto,
  DataProductConsumersDto,
  DataProductDto,
  DataProductGlossaryTermDto,
  DataProductGrantDto,
  DataProductGroupDto,
  DataProductInputConsentDto,
  DataProductInputOptionDto,
  DataProductInputPortDto,
  DataProductInputSuggestionDto,
  DataProductInputSuggestionReasonDto,
  DataProductInputSuggestionsDto,
  DataProductOptionsDto,
  DataProductOutputPortDto,
  DataProductPendingDecisionsDto,
  DataProductSummaryDto,
  DataProductUsageDto,
  DataProductVersionDto,
  DataProductVersionPortDto,
  DecideDataProductAccessRequestDto,
  DecideInputConsentDto,
  ExternalPortSpecDto,
  WorkflowPortSpecDto,
  ExternalPortViewDto,
  ExternalTargetColumnDto,
  ExternalTargetDto,
  ImportOdpsDto,
  ImportOdpsResultDto,
  MakeMainVersionDto,
  NextVersionDto,
  NextVersionPortDto,
  OdpsExportDto,
  OssieExportDto,
  OssieFileDto,
  OssieFormat,
  OssieLeftOutDto,
  OutputPortPreviewDto,
  PreviewOutputPortDto,
  PublishDataProductVersionDto,
  PublishOutputPortResultDto,
  ResultContractColumnDto,
  RequestInputConsentDto,
  SavedOutputPortDraftDto,
  SaveOutputPortDraftDto,
  SuggestDataProductInputsDto,
  TransitionDataProductLifecycleDto,
  UpdateDataProductDto,
  UpdateOutputPortDto,
};

/** Build a clean SQL-safe lowercase identifier from user text. */
export function sqlWord(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 63);
}

/** Canonical 3-part SQL address for a Data Product Output Port. */
export function productSqlName(slug: string, portName: string): string {
  const s = sqlWord(slug) || "product";
  const p = sqlWord(portName) || "main";
  return `products.${s}.${p}`;
}

export interface DataProductListFilters {
  domain?: string;
  badge?: string;
  health?: string;
  lifecycle?: string;
  glossaryTermId?: string;
  q?: string;
  /** Only the signed-in person's own: owner, steward, or owning group. */
  mine?: boolean;
}

/** Whether readers can get anything from it: not a proposal or a first draft. */
export function isServedProduct(
  product: Pick<DataProductSummaryDto, "lifecycleStatus">,
): boolean {
  return (
    product.lifecycleStatus !== "proposed" &&
    product.lifecycleStatus !== "draft"
  );
}

export function useDataProducts(filters?: DataProductListFilters) {
  const [data, setData] = useState<DataProductSummaryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const key = JSON.stringify(filters ?? {});
  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    const parsed = JSON.parse(key) as DataProductListFilters;
    api.dataProducts
      .dataProductsControllerList({
        domain: parsed.domain || undefined,
        badge: parsed.badge || undefined,
        health: parsed.health || undefined,
        lifecycle: parsed.lifecycle || undefined,
        glossaryTermId: parsed.glossaryTermId || undefined,
        q: parsed.q || undefined,
        mine: parsed.mine ? "true" : undefined,
      })
      .then((rows) => {
        if (alive) setData(rows);
      })
      .catch(async (err) => {
        const why = await apiErrorMessage(err, "Failed to load Data Products");
        if (alive) setError(why);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [key, tick]);

  return { data, loading, error, reload };
}

export function useDataProduct(idOrSlug: string | null | undefined) {
  const [data, setData] = useState<DataProductDto | null>(null);
  const [loading, setLoading] = useState(Boolean(idOrSlug));
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (!idOrSlug) {
      setData(null);
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    setError(null);
    api.dataProducts
      .dataProductsControllerGet({ id: idOrSlug })
      .then((item) => {
        if (alive) setData(item);
      })
      .catch(async (err) => {
        const why = await apiErrorMessage(err, "Failed to load Data Product");
        if (alive) setError(why);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [idOrSlug, tick]);

  return { data, loading, error, reload, setData };
}

export function useDataProductByPortAsset(assetId: string | null | undefined) {
  const [data, setData] = useState<DataProductDto | null>(null);
  const [loading, setLoading] = useState(Boolean(assetId));
  const [tick, setTick] = useState(0);

  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (!assetId) {
      setData(null);
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    api.dataProducts
      .dataProductsControllerByPortAsset({ assetId })
      .then((item) => {
        if (alive) setData(item);
      })
      .catch(() => {
        if (alive) setData(null);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [assetId, tick]);

  const port =
    data?.outputPorts.find((p) => p.backingAssetId === assetId) ?? null;
  /** Set when the table serves an older version at its own address. */
  const version =
    data?.versions.find((v) => v.ports.some((p) => p.assetId === assetId)) ??
    null;
  return { product: data, port, version, loading, reload };
}

export function useDataProductOptions(enabled = true) {
  const [data, setData] = useState<DataProductOptionsDto | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [tick, setTick] = useState(0);

  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    api.dataProducts
      .dataProductsControllerOptions()
      .then((opts) => {
        if (alive) setData(opts);
      })
      .catch(() => {
        if (alive) setData(null);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [enabled, tick]);

  return { data, loading, reload };
}

export function useDataProductUses(
  scopeType: "asset" | "source",
  scopeId: string | null | undefined,
) {
  const [data, setData] = useState<ConsumingDataProductUseDto[]>([]);
  const [loading, setLoading] = useState(Boolean(scopeId));
  const [tick, setTick] = useState(0);

  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (!scopeId) {
      setData([]);
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    api.dataProducts
      .dataProductsControllerUses({ scopeType, scopeId })
      .then((rows) => {
        if (alive) setData(rows);
      })
      .catch(() => {
        if (alive) setData([]);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [scopeType, scopeId, tick]);

  return { data, loading, reload, setData };
}

// ── Mutations ───────────────────────────────────────────────────────────────

/**
 * A scanned table as an external port would share it: its columns with what
 * they inherit, which ones are restricted (also through lineage), and where
 * the table comes from.
 */
export function fetchExternalTarget(
  assetId: string,
): Promise<ExternalTargetDto> {
  return api.dataProducts.dataProductsControllerExternalTarget({ assetId });
}

export function previewOutputPort(
  body: PreviewOutputPortDto,
): Promise<OutputPortPreviewDto> {
  return api.dataProducts.dataProductsControllerPreviewPort({
    previewOutputPortDto: body,
  });
}

/** What a product could read, by its words and by what is already picked. */
export function suggestDataProductInputs(
  body: SuggestDataProductInputsDto,
): Promise<DataProductInputSuggestionsDto> {
  return api.dataProducts.dataProductsControllerSuggestInputs({
    suggestDataProductInputsDto: body,
  });
}

export function createDataProduct(
  body: CreateDataProductDto,
): Promise<DataProductDto> {
  return api.dataProducts.dataProductsControllerCreate({
    createDataProductDto: body,
  });
}

export function updateDataProduct(
  id: string,
  body: UpdateDataProductDto,
): Promise<DataProductDto> {
  return api.dataProducts.dataProductsControllerUpdate({
    id,
    updateDataProductDto: body,
  });
}

/** A domain by this name: the one there is, or a new glossary term. */
export function createDataProductDomain(
  name: string,
): Promise<DataProductGlossaryTermDto> {
  return api.dataProducts.dataProductsControllerCreateDomain({
    createDataProductDomainDto: { name },
  });
}

export function addOutputPort(
  id: string,
  body: AddOutputPortDto,
): Promise<DataProductDto> {
  return api.dataProducts.dataProductsControllerAddOutputPort({
    id,
    addOutputPortDto: body,
  });
}

export function updateOutputPort(
  id: string,
  portId: string,
  body: UpdateOutputPortDto,
): Promise<DataProductDto> {
  return api.dataProducts.dataProductsControllerUpdateOutputPort({
    id,
    portId,
    updateOutputPortDto: body,
  });
}

export function removeOutputPort(
  id: string,
  portId: string,
): Promise<DataProductDto> {
  return api.dataProducts.dataProductsControllerRemoveOutputPort({
    id,
    portId,
  });
}

export function publishDataProductVersion(
  id: string,
  body: PublishDataProductVersionDto,
): Promise<PublishOutputPortResultDto> {
  return api.dataProducts.dataProductsControllerPublishVersion({
    id,
    publishDataProductVersionDto: body,
  });
}

/** What publishing the drafts now would give. */
export function fetchNextVersion(id: string): Promise<NextVersionDto> {
  return api.dataProducts.dataProductsControllerNextVersion({ id });
}

export function makeMainVersion(
  id: string,
  versionId: string,
  body: MakeMainVersionDto,
): Promise<DataProductDto> {
  return api.dataProducts.dataProductsControllerMakeMainVersion({
    id,
    versionId,
    makeMainVersionDto: body,
  });
}

export function serveVersion(
  id: string,
  versionId: string,
): Promise<DataProductDto> {
  return api.dataProducts.dataProductsControllerServeVersion({ id, versionId });
}

export function retireVersion(
  id: string,
  versionId: string,
): Promise<DataProductDto> {
  return api.dataProducts.dataProductsControllerRetireVersion({
    id,
    versionId,
  });
}

export function transitionDataProductLifecycle(
  id: string,
  body: TransitionDataProductLifecycleDto,
): Promise<DataProductDto> {
  return api.dataProducts.dataProductsControllerTransitionLifecycle({
    id,
    transitionDataProductLifecycleDto: body,
  });
}

export function addDataProductGrant(
  id: string,
  body: CreateDataProductGrantDto,
): Promise<DataProductGrantDto[]> {
  return api.dataProducts.dataProductsControllerAddGrant({
    id,
    createDataProductGrantDto: body,
  });
}

export function removeDataProductGrant(
  id: string,
  grantId: string,
): Promise<DataProductGrantDto[]> {
  return api.dataProducts.dataProductsControllerRemoveGrant({
    id,
    grantId,
  });
}

export function requestDataProductAccess(
  id: string,
  body: CreateDataProductAccessRequestDto,
): Promise<DataProductAccessRequestDto> {
  return api.dataProducts.dataProductsControllerRequestAccess({
    id,
    createDataProductAccessRequestDto: body,
  });
}

export function decideDataProductAccessRequest(
  id: string,
  requestId: string,
  body: DecideDataProductAccessRequestDto,
): Promise<DataProductDto> {
  return api.dataProducts.dataProductsControllerDecideAccessRequest({
    id,
    requestId,
    decideDataProductAccessRequestDto: body,
  });
}

export function blockDataProductInput(
  id: string,
  body: BlockDataProductInputDto,
): Promise<ConsumingDataProductUseDto[]> {
  return api.dataProducts.dataProductsControllerBlockInput({
    id,
    blockDataProductInputDto: body,
  });
}

export function unblockDataProductInput(
  id: string,
  inputPortId: string,
): Promise<ConsumingDataProductUseDto[]> {
  return api.dataProducts.dataProductsControllerUnblockInput({
    id,
    inputPortId,
  });
}

export function exportDataProductOdps(id: string): Promise<OdpsExportDto> {
  return api.dataProducts.dataProductsControllerExportOdps({ id });
}

export function exportDataProductOssie(
  id: string,
  format: OssieFormat,
): Promise<OssieExportDto> {
  return api.dataProducts.productSemanticsControllerOssie({ id, format });
}

export function importDataProductOdps(
  body: ImportOdpsDto,
): Promise<ImportOdpsResultDto> {
  return api.dataProducts.dataProductsControllerImportOdps({
    importOdpsDto: body,
  });
}

/** Every file as one ZIP: the ODPS file, its ODCS contracts and the Ossie files. */
export async function downloadDataProductBundle(
  product: Pick<DataProductDto, "id" | "slug">,
): Promise<void> {
  const response = await api.dataProducts.dataProductsControllerExportBundleRaw(
    {
      id: product.id,
    },
  );
  const url = URL.createObjectURL(await response.raw.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = `${product.slug}-contracts.zip`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// ── Drafts, proposals and approvals ─────────────────────────────────────────

export function fetchDataProduct(id: string): Promise<DataProductDto> {
  return api.dataProducts.dataProductsControllerGet({ id });
}

export function saveOutputPortDraft(
  id: string,
  portId: string,
  body: SaveOutputPortDraftDto,
): Promise<SavedOutputPortDraftDto> {
  return api.dataProducts.dataProductsControllerSaveDraft({
    id,
    portId,
    saveOutputPortDraftDto: body,
  });
}

export function publishOutputPort(
  id: string,
  portId: string,
): Promise<PublishOutputPortResultDto> {
  return api.dataProducts.dataProductsControllerPublishPort({ id, portId });
}

export function claimDataProduct(
  id: string,
  body: ClaimDataProductDto,
): Promise<DataProductDto> {
  return api.dataProducts.dataProductsControllerClaim({
    id,
    claimDataProductDto: body,
  });
}

export function requestInputConsent(
  id: string,
  body: RequestInputConsentDto,
): Promise<DataProductDto> {
  return api.dataProducts.dataProductsControllerRequestConsent({
    id,
    requestInputConsentDto: body,
  });
}

export function decideInputConsent(
  id: string,
  assetId: string,
  body: DecideInputConsentDto,
): Promise<unknown> {
  return api.dataProducts.dataProductsControllerDecideConsent({
    id,
    assetId,
    decideInputConsentDto: body,
  });
}

/** Every table a product may start from, and what its owner's consent says. */
export function useDataProductInputOptions(
  /** Undefined for a product that does not exist yet; null to wait. */
  productId: string | null | undefined,
) {
  const [data, setData] = useState<ReadonlyMap<
    string,
    DataProductInputOptionDto
  > | null>(null);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (productId === null) return;
    let alive = true;
    api.dataProducts
      .dataProductsControllerInputOptions({ productId })
      .then((rows) => {
        if (alive) setData(new Map(rows.map((row) => [row.assetId, row])));
      })
      .catch(() => {
        // The canvas works without the marks; saving still says the state.
        if (alive) setData((current) => current ?? new Map());
      });
    return () => {
      alive = false;
    };
  }, [productId, tick]);

  return { data, reload };
}

/** Data Products that asked to use this table, or a table of this source. */
export function useInputConsents(
  scopeType: "asset" | "source",
  scopeId: string | null | undefined,
) {
  const [data, setData] = useState<DataProductConsentRequestDto[]>([]);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (!scopeId) return;
    let alive = true;
    api.dataProducts
      .dataProductsControllerInputConsents({ scopeType, scopeId })
      .then((rows) => {
        if (alive) setData(rows);
      })
      .catch(() => {
        if (alive) setData([]);
      });
    return () => {
      alive = false;
    };
  }, [scopeType, scopeId, tick]);

  return { data, reload };
}

/**
 * Who would notice a change: products built on this one, SQL connections and
 * MCP readers of the last 30 days. Only for those who manage the product.
 */
export function useDataProductConsumers(
  productId: string | null | undefined,
  enabled = true,
) {
  const [data, setData] = useState<DataProductConsumersDto | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!productId || !enabled) {
      setData(null);
      return;
    }
    let alive = true;
    setLoading(true);
    api.dataProducts
      .dataProductsControllerConsumers({ id: productId })
      .then((next) => {
        if (alive) setData(next);
      })
      .catch(() => {
        if (alive) setData(null);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [productId, enabled]);

  return { data, loading };
}

/** What waits for this person: tables to approve, proposals to take on. */
export function usePendingProductDecisions() {
  const [data, setData] = useState<DataProductPendingDecisionsDto | null>(null);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let alive = true;
    api.dataProducts
      .dataProductsControllerPendingDecisions()
      .then((next) => {
        if (alive) setData(next);
      })
      .catch(() => {
        if (alive) setData({ consents: [], proposals: [] });
      });
    return () => {
      alive = false;
    };
  }, [tick]);

  return { data, reload };
}

/** List workspace groups via the governance principals directory. */
export async function fetchWorkspaceGroups(): Promise<DataProductGroupDto[]> {
  const principals = await api.governance.governanceControllerPrincipals({
    kinds: "group",
  });
  return principals
    .filter((p) => p.kind === "group")
    .map((p) => ({
      id: p.ref.replace(/^group:/, ""),
      name: p.displayName,
    }));
}

/** Extract a human-readable error message from a Fetch ResponseError or Error. */
export async function apiErrorMessage(
  err: unknown,
  fallback = "Request failed",
): Promise<string> {
  if (err && typeof err === "object" && "response" in err) {
    const res = (err as { response?: Response }).response;
    if (res) {
      try {
        const body = (await res.clone().json()) as {
          message?: string | string[];
        };
        if (Array.isArray(body.message)) return body.message.join(" ");
        if (typeof body.message === "string" && body.message) {
          return body.message;
        }
      } catch {
        // fall through
      }
    }
  }
  return err instanceof Error ? err.message : fallback;
}
