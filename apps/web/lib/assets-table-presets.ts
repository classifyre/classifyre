/** Governance filter values; `mine` and `stewarding` are the signed-in person's. */
export const GOVERNANCE_FILTER_VALUES = [
  "ungoverned",
  "governed",
  "draft",
  "active",
  "deprecated",
  "retired",
  "failing",
  "mine",
  "stewarding",
] as const;

export type AssetsTableColumn =
  | "source"
  | "governance"
  | "quality"
  | "sourceType"
  | "assetType"
  | "status"
  | "detectors"
  | "topFindings"
  | "severity"
  | "statusMix"
  | "lastScanned"
  | "updated";

export type AssetsTableControl =
  | "searchMode"
  | "source"
  | "schema"
  | "severity"
  | "detectors"
  | "assetStatus"
  | "governance"
  | "export";

const EVERY_COLUMN: readonly AssetsTableColumn[] = [
  "source",
  "governance",
  "quality",
  "sourceType",
  "assetType",
  "status",
  "detectors",
  "topFindings",
  "severity",
  "statusMix",
  "lastScanned",
  "updated",
];
const EVERY_CONTROL: readonly AssetsTableControl[] = [
  "searchMode",
  "source",
  "schema",
  "severity",
  "detectors",
  "assetStatus",
  "governance",
  "export",
];

/**
 * What each list shows. The scanned list is about findings; the governed one
 * about who answers for an asset and how good it is; a shared dataset has no
 * source, scan or findings worth a column; the explore list (under the map)
 * is the scanned list whole.
 */
export const ASSETS_TABLE_PRESETS = {
  all: { columns: EVERY_COLUMN, controls: EVERY_CONTROL },
  governed: {
    columns: [
      "source",
      "governance",
      "quality",
      "assetType",
      "severity",
      "lastScanned",
      "updated",
    ],
    controls: ["searchMode", "source", "schema", "governance", "export"],
  },
  shared: {
    columns: ["governance", "quality", "status", "updated"],
    controls: ["searchMode", "governance"],
    // A shared dataset is always owned: what is left to pick is its lifecycle.
    governance: ["draft", "active", "deprecated", "retired"],
  },
  // Under the map: the scanned list whole, every filter of it drawn there too.
  explore: { columns: EVERY_COLUMN, controls: EVERY_CONTROL },
} satisfies Record<
  string,
  {
    columns: readonly AssetsTableColumn[];
    controls: readonly AssetsTableControl[];
    /** The governance filter's choices, when not all of them make sense. */
    governance?: readonly (typeof GOVERNANCE_FILTER_VALUES)[number][];
  }
>;
export type AssetsTablePreset = keyof typeof ASSETS_TABLE_PRESETS;
