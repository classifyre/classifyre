/** What the API answers about Data Products, shared by their tests. */

export const NOW = "2026-12-17T09:00:00.000Z";
export const TEAM = { id: "grp-finance", name: "Finance Data" };
export const ALICE = { ref: "user:alice", name: "Alice" };

export const DOMAINS = [
  { id: "dom-finance", key: "finance", term: "Finance" },
  { id: "dom-sales", key: "sales", term: "Sales" },
];

export const consent = (status: string, reason: string) => ({
  status,
  reason,
  basisRole: null,
  basis: null,
  deciders: status === "pending" ? [{ ref: "user:olga", name: "Olga" }] : [],
  requestedBy: null,
  requestedAt: null,
  decidedBy: null,
  decidedAt: null,
  note: null,
  canDecide: false,
});

export const table = (assetId: string, sqlName: string, sourceId: string) => ({
  assetId,
  sourceId,
  name: sqlName.split(".").pop(),
  schema: sqlName.split(".")[1],
  table: sqlName.split(".")[2],
  sqlName,
  queryable: true,
  canQuery: true,
  columns: [
    { name: "id", type: "BIGINT", isPrimaryKey: true, nullable: false },
    { name: "amount", type: "NUMERIC", nullable: true },
  ],
});

export const CATALOG = {
  canQueryAll: true,
  limits: { maxRows: 1000, timeoutSeconds: 60, exportMaxRows: 10000 },
  sources: [
    {
      id: "s-shop",
      name: "Shop",
      type: "POSTGRESQL",
      sqlName: "shop",
      queryable: true,
      tables: [
        table("a-orders", "shop.public.orders", "s-shop"),
        table("a-payroll", "shop.public.payroll", "s-shop"),
      ],
    },
    {
      id: "s-products",
      name: "Data Products",
      type: "DATA_PRODUCT",
      sqlName: "products",
      queryable: true,
      tables: [
        table("a-regions", "products.regions.main", "s-products"),
        table("a-own", "products.revenue.main", "s-products"),
      ],
    },
  ],
  relations: [],
};

export const OPTIONS = [
  ["a-orders", "catalog_asset", consent("not_required", "ungoverned")],
  ["a-payroll", "governed_asset", consent("pending", "awaiting_owner")],
  ["a-regions", "upstream_output_port", consent("auto_approved", "group_role")],
].map(([assetId, kind, c]) => ({
  assetId,
  kind,
  consent: c,
  blocked: false,
  problem: null,
}));

export const input = (assetId: string, sqlName: string, c: object) => ({
  id: null,
  outputPortId: "port-1",
  outputPortName: "main",
  inputKind: "governed_asset",
  assetId,
  sqlName,
  name: sqlName,
  sourceId: "s-shop",
  sourceName: "Shop",
  answeredBy: [],
  groupCanQuery: true,
  groupRows: "all",
  youGovern: false,
  blocked: false,
  blockedReason: null,
  consent: c,
});

export function product(draft: object, overrides: object = {}) {
  return {
    id: "dp-1",
    slug: "revenue",
    name: "Revenue",
    domains: [DOMAINS[0]],
    description: "",
    intendedAudience: "",
    owner: ALICE,
    owningGroup: TEAM,
    lifecycleStatus: "draft",
    buildKind: "live_sql",
    badge: "none",
    currentVersion: "0.0.0",
    usage: { days: 30, reads: 0, readers: 0, previous: 0, perDay: [] },
    healthStatus: "healthy",
    healthSummary: {
      totalPorts: 1,
      healthyPorts: 0,
      failingQualityPorts: 0,
      blockedPorts: 0,
      unavailablePorts: 0,
      updatedAt: NOW,
    },
    sqlGatewayOpen: false,
    tags: [],
    outputPortCount: 1,
    inputPortCount: 0,
    metricCount: 0,
    unpublishedMetrics: [],
    canQuery: true,
    canClaim: false,
    context: {},
    glossaryTerms: [],
    slaMetadata: {},
    stewards: [],
    promotedAt: null,
    certifiedAt: null,
    outputPorts: [
      {
        id: "port-1",
        dataProductId: "dp-1",
        portName: "main",
        displayName: "main",
        description: "",
        portType: "live_sql",
        backingAssetId: null,
        isPublished: false,
        hasUnpublishedChanges: true,
        sqlName: "products.revenue.main",
        owningGroup: TEAM,
        sqlDefinition: null,
        sourceAssetId: null,
        selectedColumns: [],
        revision: 0,
        isRequiredForHealth: true,
        sqlGatewayOverride: null,
        runtimeStatus: "draft",
        unavailableWhy: null,
        canQuery: false,
        columnCount: 0,
        maskedColumnCount: 0,
        inputCount: 0,
        columns: [],
        inputs: [],
        sampleQueries: [],
        context: {},
        draft,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ],
    inputPorts: [],
    grants: [],
    accessRequests: [],
    versions: [],
    certificationGate: { passed: false, checks: [] },
    createdBy: ALICE,
    createdAt: NOW,
    updatedAt: NOW,
    canEdit: true,
    canManage: true,
    canCertify: false,
    ...overrides,
  };
}

/** A published output port; `product({}, { outputPorts: [livePort()] })`. */
export function livePort(overrides: object = {}) {
  return {
    id: "port-1",
    dataProductId: "dp-1",
    portName: "main",
    displayName: "main",
    description: "",
    portType: "live_sql",
    backingAssetId: "a-own",
    isPublished: true,
    hasUnpublishedChanges: false,
    sqlName: "products.revenue.main",
    owningGroup: TEAM,
    sqlDefinition: "SELECT id, amount FROM shop.public.orders",
    sourceAssetId: null,
    selectedColumns: [],
    revision: 1,
    isRequiredForHealth: true,
    sqlGatewayOverride: null,
    runtimeStatus: "ok",
    unavailableWhy: null,
    canQuery: true,
    columnCount: 2,
    maskedColumnCount: 0,
    inputCount: 1,
    columns: [],
    inputs: [],
    sampleQueries: [],
    context: {},
    draft: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

export const json = (body: unknown, status = 200) => ({
  status,
  contentType: "application/json",
  body: JSON.stringify(body),
});
