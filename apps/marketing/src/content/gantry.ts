import type { TopicId } from "@site/src/content/topics/types";
import type { Locale } from "@site/src/lib/locale";

import { localized } from "@site/src/content/localized";
import de from "@site/src/content/texts/de/gantry.json";
import es from "@site/src/content/texts/es/gantry.json";
import it from "@site/src/content/texts/it/gantry.json";
import fr from "@site/src/content/texts/fr/gantry.json";
import sv from "@site/src/content/texts/sv/gantry.json";
import pl from "@site/src/content/texts/pl/gantry.json";

/**
 * The gantry at the top of each comparison page: five systems, the tools
 * compared, and what each tool gives you there. It shows in a picture what
 * the page's own, sourced comparison says in words; change them together.
 */

export interface GantryReach {
  say: string;
  /** Green when the tool fully does it there, white when only partly. */
  full: boolean;
}

export interface GantryCopy {
  label: string;
  sceneLabel: string;
  systems: readonly { id: string; name: string }[];
  tools: readonly {
    name: string;
    /** On the button, when the name is long. */
    short?: string;
    marks: readonly string[];
    reach: readonly (GantryReach | null)[];
    say: string;
  }[];
}

export type ComparisonId = Extract<
  TopicId,
  | "microsoft-purview-alternative"
  | "datahub-openmetadata-comparison"
  | "delta-sharing-alternative"
  | "immuta-alternative"
  | "unity-catalog-alternative"
>;

export type GantryBook = Record<ComparisonId, GantryCopy>;

const yes = (say: string): GantryReach => ({ say, full: true });
const partly = (say: string): GantryReach => ({ say, full: false });
const rows = yes("Masked rows");

export const en: GantryBook = {
  "microsoft-purview-alternative": {
    label: "Before and after 12 November 2027",
    sceneLabel:
      "A gantry with a lamp over five systems. Microsoft Purview lights all of them until 12 November 2027. After that only Microsoft 365 stays lit. Classifyre lights the four databases and CRMs again.",
    systems: [
      { id: "MICROSOFT_365", name: "Microsoft 365" },
      { id: "MSSQL", name: "SQL Server" },
      { id: "DYNAMICS_365", name: "Dynamics" },
      { id: "POSTGRESQL", name: "PostgreSQL" },
      { id: "SALESFORCE", name: "Salesforce" },
    ],
    tools: [
      {
        name: "Microsoft Purview",
        short: "Purview today",
        marks: ["microsoft"],
        reach: [
          yes("Compliance"),
          partly("Catalog"),
          partly("Catalog"),
          partly("Catalog"),
          partly("Catalog"),
        ],
        say: "Today Purview lists your databases in Unified Catalog and Data Map, and protects mail and documents in Microsoft 365.",
      },
      {
        name: "After 12 Nov 2027",
        marks: ["microsoft"],
        reach: [yes("Stays"), null, null, null, null],
        say: "Data Governance ends. Security and Compliance for Microsoft 365 stays. Microsoft’s own path for the rest is Fabric.",
      },
      {
        name: "Classifyre",
        short: "With Classifyre",
        marks: ["classifyre"],
        reach: [partly("Scan"), rows, rows, rows, rows],
        say: "Classifyre takes the databases and CRMs where they are and masks them in every query. Keep Purview for mail and documents.",
      },
    ],
  },
  "datahub-openmetadata-comparison": {
    label: "What do you get from each tool?",
    sceneLabel:
      "A gantry with a lamp over five systems. DataHub gives metadata and lineage for all of them, OpenMetadata adds data quality tests, Classifyre gives masked rows.",
    systems: [
      { id: "SNOWFLAKE", name: "Snowflake" },
      { id: "POSTGRESQL", name: "PostgreSQL" },
      { id: "DATABRICKS", name: "Databricks" },
      { id: "MSSQL", name: "SQL Server" },
      { id: "SALESFORCE", name: "Salesforce" },
    ],
    tools: [
      {
        name: "DataHub",
        marks: ["datahub"],
        reach: Array.from({ length: 5 }, () => yes("Metadata")),
        say: "A map of your data: what exists, who owns it, where it flows. It has the most connectors of the three. The rows stay outside.",
      },
      {
        name: "OpenMetadata",
        marks: ["openmetadata"],
        reach: Array.from({ length: 5 }, () => yes("Metadata, tests")),
        say: "A map as well, with data quality tests and tags for personal data built in. Queries still go around it.",
      },
      {
        name: "Classifyre",
        marks: ["classifyre"],
        reach: Array.from({ length: 5 }, () => rows),
        say: "You get the rows themselves, with personal data masked, in SQL, BI tools and AI assistants. It has fewer connectors than the two catalogs.",
      },
    ],
  },
  "delta-sharing-alternative": {
    label: "What reaches the other side?",
    sceneLabel:
      "A gantry with a lamp over five systems. Delta Sharing hands out whole files from Delta tables. Classifyre hands out masked rows from all five. Together, Classifyre reads the share as a source.",
    systems: [
      { id: "delta", name: "Delta tables" },
      { id: "ICEBERG_REST", name: "Iceberg" },
      { id: "S3_COMPATIBLE_STORAGE", name: "Parquet on S3" },
      { id: "POSTGRESQL", name: "PostgreSQL" },
      { id: "SALESFORCE", name: "Salesforce" },
    ],
    tools: [
      {
        name: "Delta Sharing",
        marks: ["delta"],
        reach: [yes("Whole files"), partly("Unity only"), null, null, null],
        say: "The partner downloads the table’s files straight from storage. Strong for terabytes and Spark. The protocol has no masks and no row filters.",
      },
      {
        name: "Classifyre",
        marks: ["classifyre"],
        reach: [rows, rows, rows, rows, rows],
        say: "The partner asks in SQL or a BI tool and gets an answer: only their rows, with names masked. Not made for moving terabytes.",
      },
      {
        name: "Both together",
        marks: ["delta", "classifyre"],
        reach: [yes("Shared, masked"), rows, rows, rows, rows],
        say: "Somebody shares Delta tables with you? Classifyre reads the share as a source, finds the personal data in it and masks it for your teams.",
      },
    ],
  },
  "immuta-alternative": {
    label: "Where do the rules work?",
    sceneLabel:
      "A gantry with a lamp over five systems. Immuta works inside Snowflake and Databricks and partly elsewhere. Classifyre works in front of all five.",
    systems: [
      { id: "SNOWFLAKE", name: "Snowflake" },
      { id: "DATABRICKS", name: "Databricks" },
      { id: "POSTGRESQL", name: "PostgreSQL" },
      { id: "ORACLE", name: "Oracle" },
      { id: "S3_COMPATIBLE_STORAGE", name: "Files on S3" },
    ],
    tools: [
      {
        name: "Immuta",
        marks: ["immuta"],
        reach: [
          yes("Native policy"),
          yes("Native policy"),
          partly("Partly"),
          partly("Partly"),
          partly("Partly"),
        ],
        say: "Immuta writes your policies into the warehouse itself, so they also hold in its own notebooks and consoles. It is a commercial product.",
      },
      {
        name: "Classifyre",
        marks: ["classifyre"],
        reach: [rows, rows, rows, rows, rows],
        say: "Classifyre stands in front of all of them and masks what is read through it. Whoever logs in to Snowflake directly follows Snowflake’s rules.",
      },
    ],
  },
  "unity-catalog-alternative": {
    label: "Which part of your data?",
    sceneLabel:
      "A gantry with a lamp over five things. Unity Catalog lights Databricks tables and notebooks, and partly the systems outside. Classifyre lights tables, databases, CRM and files, but not notebooks. Together all five are lit.",
    systems: [
      { id: "notebook", name: "Notebooks" },
      { id: "DATABRICKS", name: "Delta tables" },
      { id: "POSTGRESQL", name: "PostgreSQL" },
      { id: "SALESFORCE", name: "Salesforce" },
      { id: "S3_COMPATIBLE_STORAGE", name: "Files on S3" },
    ],
    tools: [
      {
        name: "Unity Catalog",
        marks: ["unity"],
        reach: [
          yes("Native"),
          yes("Native"),
          partly("Federated"),
          partly("Partly"),
          partly("Volumes"),
        ],
        say: "Inside Databricks nothing is closer to the work: tables, notebooks, Spark and models follow its rules.",
      },
      {
        name: "Classifyre",
        marks: ["classifyre"],
        reach: [null, rows, rows, rows, rows],
        say: "Classifyre covers what lives beside Databricks as well, on your own servers. It does not govern notebooks or Spark jobs.",
      },
      {
        name: "Side by side",
        marks: ["unity", "classifyre"],
        reach: [yes("Unity Catalog"), yes("Either one"), rows, rows, rows],
        say: "Many teams need both: Unity Catalog for the people who build in Databricks, Classifyre for everyone who reads across systems.",
      },
    ],
  },
};

const getBook = localized<GantryBook>(en, { de, es, it, fr, sv, pl });

export function getGantry(locale: Locale, id: TopicId): GantryCopy | undefined {
  const book: Partial<Record<TopicId, GantryCopy>> = getBook(locale);
  return book[id];
}
