import { useCallback, useEffect, useState } from "react";
import {
  api,
  type DataConnectionExposureDto,
  type DataConnectionExposureItemDto,
  type DataConnectionReachableSourceDto,
  type DataConnectionDto,
  type DataConnectionEndpointDto,
  type DataConnectionListDto,
  type DataConnectionSecretDto,
} from "@workspace/api-client";

export {
  connectionStrings,
  endpointState,
  endpointTlsFlags,
  powerBiHintKey,
  SQL_DIRECT_TLS_DOCS_HREF,
  SQL_SETUP_DOCS_HREF,
} from "./sql-endpoint-state";
export type { EndpointState, EndpointTlsFlags } from "./sql-endpoint-state";

export type {
  DataConnectionExposureDto,
  DataConnectionExposureItemDto,
  DataConnectionReachableSourceDto,
  DataConnectionDto,
  DataConnectionEndpointDto,
  DataConnectionListDto,
  DataConnectionSecretDto,
};

/** Whose connections a list shows (docs/prd/DQ-data-query.md §5.7). */
export type ConnectionsScope =
  | { kind: "mine" }
  | { kind: "all" }
  | { kind: "asset"; id: string }
  | { kind: "source"; id: string };

function load(scope: ConnectionsScope): Promise<DataConnectionListDto> {
  const sql = api.sqlConnections;
  switch (scope.kind) {
    case "mine":
      return sql.dataConnectionControllerMine();
    case "all":
      return sql.dataConnectionControllerAll();
    case "asset":
      return sql.dataConnectionControllerForAsset({ id: scope.id });
    case "source":
      return sql.dataConnectionControllerForSource({ id: scope.id });
  }
}

export function useDataConnections(scope: ConnectionsScope | null) {
  const key = scope ? `${scope.kind}:${"id" in scope ? scope.id : ""}` : "";
  const [data, setData] = useState<DataConnectionListDto | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(Boolean(scope));
  const reload = useCallback(async () => {
    if (!scope) return;
    setLoading(true);
    try {
      setData(await load(scope));
      setError(null);
    } catch (caught) {
      setError(caught);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { data, error, loading, reload };
}

export function useSqlEndpoint() {
  const [endpoint, setEndpoint] = useState<DataConnectionEndpointDto | null>(
    null,
  );
  useEffect(() => {
    let alive = true;
    void api.sqlConnections
      .dataConnectionControllerEndpoint()
      .then((value) => alive && setEndpoint(value))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return endpoint;
}

export const createConnection = (body: {
  name: string;
  expiresInDays?: number;
  scope?: string[];
}) =>
  api.sqlConnections.dataConnectionControllerCreate({
    createDataConnectionDto: body,
  });

export const issueConnection = (body: {
  personRef: string;
  name: string;
  expiresInDays?: number;
  scope?: string[];
}) =>
  api.sqlConnections.dataConnectionControllerIssue({
    issueDataConnectionDto: body,
  });

export const newPassword = (id: string) =>
  api.sqlConnections.dataConnectionControllerPassword({ id });

export const revokeConnection = (id: string, reason?: string) =>
  api.sqlConnections.dataConnectionControllerRevoke({
    id,
    revokeDataConnectionDto: { reason },
  });

export const blockConnection = (
  id: string,
  target: { type: "source" | "asset"; id: string; reason?: string },
) =>
  api.sqlConnections.dataConnectionControllerBlock({
    id,
    blockDataConnectionDto: {
      type: target.type,
      id: target.id,
      reason: target.reason,
    } as never,
  });

export const unblockConnection = (id: string, blockId: string) =>
  api.sqlConnections.dataConnectionControllerUnblock({ id, blockId });

/** What the caller may put in a connection: readable by them and open to SQL connections. */
export function useReachable(enabled = true, version = 0) {
  const [sources, setSources] = useState<DataConnectionReachableSourceDto[] | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void api.sqlConnections
      .dataConnectionControllerReachable()
      .then((value) => alive && setSources(value))
      .catch(() => alive && setSources([]));
    return () => {
      alive = false;
    };
  }, [enabled, version]);
  return sources;
}

export function useExposures() {
  const [items, setItems] = useState<DataConnectionExposureItemDto[] | null>(null);
  const reload = useCallback(async () => {
    try {
      setItems(await api.sqlConnections.dataConnectionControllerExposures());
    } catch {
      setItems([]);
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { items, reload };
}

export const setExposure = (
  target: { type: "asset" | "source"; id: string },
  open: boolean,
  options?: { inherit?: boolean },
) =>
  target.type === "asset"
    ? api.sqlConnections.dataConnectionControllerExposeAsset({
        id: target.id,
        setDataConnectionExposureDto: {
          open,
          ...(options?.inherit ? { inherit: true } : {}),
        },
      })
    : api.sqlConnections.dataConnectionControllerExposeSource({
        id: target.id,
        setDataConnectionExposureDto: { open },
      });
