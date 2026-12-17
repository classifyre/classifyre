import type {
  DataProductDto,
  DataProductOutputPortDto,
} from "@workspace/api-client";

/** The tabs of a product's page, in the order they are shown. */
export const PRODUCT_TABS = [
  "overview",
  "ports",
  "access",
  "activity",
  "versions",
] as const;
export type ProductTab = (typeof PRODUCT_TABS)[number];

/** What an output port shows, the same as a table in Query data. */
export const PORT_VIEWS = [
  "data",
  "overview",
  "definition",
  "governance",
  "connections",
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
  if (assetTab === "activity") return `/data-products/${product.id}?tab=activity`;
  const view = PORT_VIEWS.find((known) => known === assetTab);
  return portPath(product, port, view);
}

export interface ProductPageState {
  tab: ProductTab;
  /** A port's SQL name; it may no longer exist (see `portNamed`). */
  port: string | null;
  view: PortView;
}

export function readProductPage(query: string): ProductPageState {
  const params = new URLSearchParams(query);
  return {
    tab: PRODUCT_TABS.find((tab) => tab === params.get("tab")) ?? "overview",
    port: params.get("port"),
    view: PORT_VIEWS.find((view) => view === params.get("view")) ?? "data",
  };
}

/** The same, as query parameters; what is the default stays out of the URL. */
export function writeProductPage(
  query: string,
  state: ProductPageState,
): string {
  const params = new URLSearchParams(query);
  const onPorts = state.tab === "ports";
  const set = (key: string, value: string | null) =>
    value === null ? params.delete(key) : params.set(key, value);
  set("tab", state.tab === "overview" ? null : state.tab);
  set("port", onPorts ? state.port : null);
  set("view", onPorts && state.view !== "data" ? state.view : null);
  return params.toString();
}

/** The port a link names, or the first one when it is gone or renamed. */
export function portNamed<T extends { portName: string }>(
  ports: readonly T[],
  name: string | null,
): T | null {
  return ports.find((port) => port.portName === name) ?? ports[0] ?? null;
}
