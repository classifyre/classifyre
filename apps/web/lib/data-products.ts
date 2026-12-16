"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@workspace/api-client";
import type {
  AddOutputPortDto,
  BlockDataProductInputDto,
  ConsumingDataProductUseDto,
  CreateDataProductAccessRequestDto,
  CreateDataProductDto,
  CreateDataProductGrantDto,
  DataProductAccessRequestDto,
  DataProductDto,
  DataProductGrantDto,
  DataProductGroupDto,
  DataProductOptionsDto,
  DataProductOutputPortDto,
  DataProductSummaryDto,
  DecideDataProductAccessRequestDto,
  ImportOdpsDto,
  ImportOdpsResultDto,
  OdpsExportDto,
  OutputPortPreviewDto,
  PreviewOutputPortDto,
  PublishDataProductVersionDto,
  TransitionDataProductLifecycleDto,
  UpdateDataProductDto,
  UpdateOutputPortDto,
} from "@workspace/api-client";

export type {
  AddOutputPortDto,
  BlockDataProductInputDto,
  ConsumingDataProductUseDto,
  CreateDataProductAccessRequestDto,
  CreateDataProductDto,
  CreateDataProductGrantDto,
  DataProductAccessRequestDto,
  DataProductDto,
  DataProductGrantDto,
  DataProductGroupDto,
  DataProductOptionsDto,
  DataProductOutputPortDto,
  DataProductSummaryDto,
  DecideDataProductAccessRequestDto,
  ImportOdpsDto,
  ImportOdpsResultDto,
  OdpsExportDto,
  OutputPortPreviewDto,
  PreviewOutputPortDto,
  PublishDataProductVersionDto,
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
      })
      .then((rows) => {
        if (alive) setData(rows);
      })
      .catch((err) => {
        if (alive) {
          setError(
            err instanceof Error ? err.message : "Failed to load Data Products",
          );
        }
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
      .catch((err) => {
        if (alive) {
          setError(
            err instanceof Error ? err.message : "Failed to load Data Product",
          );
        }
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
  return { product: data, port, loading, reload };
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

export function previewOutputPort(
  body: PreviewOutputPortDto,
): Promise<OutputPortPreviewDto> {
  return api.dataProducts.dataProductsControllerPreviewPort({
    previewOutputPortDto: body,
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

export function deleteDataProduct(id: string): Promise<void> {
  return api.dataProducts.dataProductsControllerRemove({ id });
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
): Promise<DataProductDto> {
  return api.dataProducts.dataProductsControllerPublishVersion({
    id,
    publishDataProductVersionDto: body,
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

export function importDataProductOdps(
  body: ImportOdpsDto,
): Promise<ImportOdpsResultDto> {
  return api.dataProducts.dataProductsControllerImportOdps({
    importOdpsDto: body,
  });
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
