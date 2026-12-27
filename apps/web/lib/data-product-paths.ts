import type {
  DataProductDto,
  DataProductOutputPortDto,
} from "@workspace/api-client";

/** The tabs of a product's page, in the order they are shown. */
export const PRODUCT_TABS = [
  "overview",
  "ports",
  "metrics",
  "access",
  "activity",
  "versions",
] as const;
export type ProductTab = (typeof PRODUCT_TABS)[number];

/**
 * What an output port shows, the same as a table in Query data. Its rows come
 * last: opening them runs a query.
 */
export const PORT_VIEWS = [
  "overview",
  "definition",
  "governance",
  "connections",
  "activity",
  "data",
] as const;
export type PortView = (typeof PORT_VIEWS)[number];

type ProductId = Pick<DataProductDto, "id">;

/** The page a product is edited on, open on one of its ports. */
export function editPath(
  product: ProductId,
  port?: Pick<DataProductOutputPortDto, "id">,
): string {
  const path = `/data-products/${product.id}/edit`;
  return port ? `${path}?port=${port.id}` : path;
}

/** Where to go after saving: a draft is worked on, a live port is shown. */
export function productPath(
  product: ProductId,
  port?: Pick<DataProductOutputPortDto, "id" | "isPublished">,
): string {
  return port && !port.isPublished
    ? editPath(product, port)
    : `/data-products/${product.id}`;
}

/** A port inside its product, optionally on one of its views. */
export function portPath(
  product: ProductId,
  port: Pick<DataProductOutputPortDto, "portName">,
  view?: PortView,
): string {
  const query = new URLSearchParams({ tab: "ports", port: port.portName });
  if (view) query.set("view", view);
  return `/data-products/${product.id}?${query.toString()}`;
}

/** The product page that shows what a tab of the port's asset page showed. */
export function pathForPortAsset(
  product: ProductId,
  port: Pick<DataProductOutputPortDto, "portName">,
  assetTab: string | null,
): string {
  const view = PORT_VIEWS.find((known) => known === assetTab);
  return portPath(product, port, view);
}

/** One version of a product; `draft` is the one that is not published yet. */
export const DRAFT_VERSION = "draft";
export function versionPath(product: ProductId, version: string): string {
  const query = new URLSearchParams({ tab: "versions", version });
  return `/data-products/${product.id}?${query.toString()}`;
}

/** What the Metrics tab shows: the list, asking them, or tables and keys. */
export const METRICS_VIEWS = ["list", "try", "tables"] as const;
export type MetricsView = (typeof METRICS_VIEWS)[number];

/** A metric inside its product, or all of them. */
export function metricPath(product: ProductId, metric?: string): string {
  const query = new URLSearchParams({ tab: "metrics" });
  if (metric) query.set("metric", metric);
  return `/data-products/${product.id}?${query.toString()}`;
}

/** The page a metric is added on. */
export const newMetricPath = (product: ProductId): string =>
  `/data-products/${product.id}/metrics/new`;

/** The page a metric is changed on. */
export const editMetricPath = (product: ProductId, metricId: string): string =>
  `/data-products/${product.id}/metrics/${encodeURIComponent(metricId)}/edit`;

/** Live ports first: a draft has nothing to read yet. */
export function portsInOrder<T extends { isPublished: boolean }>(
  ports: readonly T[],
): T[] {
  return [
    ...ports.filter((port) => port.isPublished),
    ...ports.filter((port) => !port.isPublished),
  ];
}

export interface ProductPageState {
  tab: ProductTab;
  /** A port's SQL name; it may no longer exist (see `portNamed`). */
  port: string | null;
  view: PortView;
  /** The version whose details are open. */
  version: string | null;
  /** The metric whose details are open, by its name or id. */
  metric: string | null;
  metricsView: MetricsView;
  /** What *Try it* asks, so that a link opens the same question. */
  ask: string | null;
}

export function readProductPage(query: string): ProductPageState {
  const params = new URLSearchParams(query);
  return {
    tab: PRODUCT_TABS.find((tab) => tab === params.get("tab")) ?? "overview",
    port: params.get("port"),
    view: PORT_VIEWS.find((view) => view === params.get("view")) ?? "overview",
    version: params.get("version"),
    metric: params.get("metric"),
    metricsView:
      (params.get("tab") === "metrics" &&
        METRICS_VIEWS.find((view) => view === params.get("view"))) ||
      "list",
    ask: params.get("ask"),
  };
}

/** The same, as query parameters, so that every tab can be linked to. */
export function writeProductPage(
  query: string,
  state: ProductPageState,
): string {
  const params = new URLSearchParams(query);
  const onPorts = state.tab === "ports";
  const set = (key: string, value: string | null) =>
    value === null ? params.delete(key) : params.set(key, value);
  set("tab", state.tab);
  set("port", onPorts ? state.port : null);
  const onMetrics = state.tab === "metrics";
  set(
    "view",
    onPorts && state.port
      ? state.view
      : onMetrics && state.metricsView !== "list"
        ? state.metricsView
        : null,
  );
  set("version", state.tab === "versions" ? state.version : null);
  set("metric", onMetrics ? state.metric : null);
  set("ask", onMetrics && state.metricsView === "try" ? state.ask : null);
  return params.toString();
}

/** The port a link names, or the first one when it is gone or renamed. */
export function portNamed<T extends { portName: string }>(
  ports: readonly T[],
  name: string | null,
): T | null {
  return ports.find((port) => port.portName === name) ?? ports[0] ?? null;
}
