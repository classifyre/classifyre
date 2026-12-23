import type { GantryBook, GantryReach } from "./gantry";

const yes = (say: string): GantryReach => ({ say, full: true });
const partly = (say: string): GantryReach => ({ say, full: false });
const rows = yes("Maskierte Zeilen");

const de: GantryBook = {
  "microsoft-purview-alternative": {
    label: "Vor und nach dem 12. November 2027",
    sceneLabel:
      "Ein Portal mit einer Lampe über fünf Systemen. Microsoft Purview beleuchtet bis 12. November 2027 alle. Danach bleibt nur Microsoft 365 hell. Classifyre beleuchtet die vier Datenbanken und CRMs wieder.",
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
        short: "Purview heute",
        marks: ["microsoft"],
        reach: [
          yes("Compliance"),
          partly("Katalog"),
          partly("Katalog"),
          partly("Katalog"),
          partly("Katalog"),
        ],
        say: "Heute führt Purview Ihre Datenbanken in Unified Catalog und Data Map und schützt E-Mails und Dokumente in Microsoft 365.",
      },
      {
        name: "Nach dem 12.11.2027",
        marks: ["microsoft"],
        reach: [yes("Bleibt"), null, null, null, null],
        say: "Data Governance endet. Security und Compliance für Microsoft 365 bleiben. Für den Rest sieht Microsoft Fabric vor.",
      },
      {
        name: "Classifyre",
        short: "Mit Classifyre",
        marks: ["classifyre"],
        reach: [partly("Scan"), rows, rows, rows, rows],
        say: "Classifyre nimmt die Datenbanken und CRMs, wo sie sind, und maskiert sie in jeder Abfrage. Für E-Mails und Dokumente behalten Sie Purview.",
      },
    ],
  },
  "datahub-openmetadata-comparison": {
    label: "Was bekommen Sie von welchem Werkzeug?",
    sceneLabel:
      "Ein Portal mit einer Lampe über fünf Systemen. DataHub liefert für alle Metadaten und Lineage, OpenMetadata zusätzlich Qualitätstests, Classifyre maskierte Zeilen.",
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
        reach: Array.from({ length: 5 }, () => yes("Metadaten")),
        say: "Eine Karte Ihrer Daten: was es gibt, wem es gehört, wohin es fließt. Mit den meisten Konnektoren der drei. Die Zeilen bleiben draußen.",
      },
      {
        name: "OpenMetadata",
        marks: ["openmetadata"],
        reach: Array.from({ length: 5 }, () => yes("Metadaten, Tests")),
        say: "Ebenfalls eine Karte, mit eingebauten Qualitätstests und Markierungen für personenbezogene Daten. Abfragen laufen weiter daran vorbei.",
      },
      {
        name: "Classifyre",
        marks: ["classifyre"],
        reach: Array.from({ length: 5 }, () => rows),
        say: "Sie bekommen die Zeilen selbst, personenbezogene Daten maskiert, in SQL, BI-Werkzeugen und KI-Assistenten. Mit weniger Konnektoren als die beiden Kataloge.",
      },
    ],
  },
  "delta-sharing-alternative": {
    label: "Was kommt auf der anderen Seite an?",
    sceneLabel:
      "Ein Portal mit einer Lampe über fünf Systemen. Delta Sharing gibt ganze Dateien aus Delta-Tabellen heraus. Classifyre gibt maskierte Zeilen aus allen fünf heraus. Zusammen liest Classifyre den Share als Quelle.",
    systems: [
      { id: "delta", name: "Delta-Tabellen" },
      { id: "ICEBERG_REST", name: "Iceberg" },
      { id: "S3_COMPATIBLE_STORAGE", name: "Parquet auf S3" },
      { id: "POSTGRESQL", name: "PostgreSQL" },
      { id: "SALESFORCE", name: "Salesforce" },
    ],
    tools: [
      {
        name: "Delta Sharing",
        marks: ["delta"],
        reach: [
          yes("Ganze Dateien"),
          partly("Nur mit Unity"),
          null,
          null,
          null,
        ],
        say: "Der Partner lädt die Dateien der Tabelle direkt aus dem Speicher. Stark bei Terabytes und Spark. Das Protokoll kennt weder Masken noch Zeilenfilter.",
      },
      {
        name: "Classifyre",
        marks: ["classifyre"],
        reach: [rows, rows, rows, rows, rows],
        say: "Der Partner fragt in SQL oder einem BI-Werkzeug und bekommt eine Antwort: nur seine Zeilen, Namen maskiert. Nicht für den Transport von Terabytes gedacht.",
      },
      {
        name: "Beides zusammen",
        marks: ["delta", "classifyre"],
        reach: [yes("Geteilt, maskiert"), rows, rows, rows, rows],
        say: "Jemand teilt Delta-Tabellen mit Ihnen? Classifyre liest den Share als Quelle, findet die personenbezogenen Daten darin und maskiert sie für Ihre Teams.",
      },
    ],
  },
  "immuta-alternative": {
    label: "Wo wirken die Regeln?",
    sceneLabel:
      "Ein Portal mit einer Lampe über fünf Systemen. Immuta wirkt in Snowflake und Databricks und teilweise anderswo. Classifyre wirkt vor allen fünf.",
    systems: [
      { id: "SNOWFLAKE", name: "Snowflake" },
      { id: "DATABRICKS", name: "Databricks" },
      { id: "POSTGRESQL", name: "PostgreSQL" },
      { id: "ORACLE", name: "Oracle" },
      { id: "S3_COMPATIBLE_STORAGE", name: "Dateien auf S3" },
    ],
    tools: [
      {
        name: "Immuta",
        marks: ["immuta"],
        reach: [
          yes("Native Regel"),
          yes("Native Regel"),
          partly("Teilweise"),
          partly("Teilweise"),
          partly("Teilweise"),
        ],
        say: "Immuta schreibt Ihre Regeln in das Warehouse selbst. Sie gelten dort also auch in Notebooks und Konsolen. Es ist ein kommerzielles Produkt.",
      },
      {
        name: "Classifyre",
        marks: ["classifyre"],
        reach: [rows, rows, rows, rows, rows],
        say: "Classifyre steht vor allen und maskiert, was darüber gelesen wird. Wer sich direkt bei Snowflake anmeldet, folgt den Regeln von Snowflake.",
      },
    ],
  },
  "unity-catalog-alternative": {
    label: "Welcher Teil Ihrer Daten?",
    sceneLabel:
      "Ein Portal mit einer Lampe über fünf Dingen. Unity Catalog beleuchtet Tabellen und Notebooks in Databricks und teilweise die Systeme draußen. Classifyre beleuchtet Tabellen, Datenbanken, CRM und Dateien, aber keine Notebooks. Zusammen sind alle fünf hell.",
    systems: [
      { id: "notebook", name: "Notebooks" },
      { id: "DATABRICKS", name: "Delta-Tabellen" },
      { id: "POSTGRESQL", name: "PostgreSQL" },
      { id: "SALESFORCE", name: "Salesforce" },
      { id: "S3_COMPATIBLE_STORAGE", name: "Dateien auf S3" },
    ],
    tools: [
      {
        name: "Unity Catalog",
        marks: ["unity"],
        reach: [
          yes("Nativ"),
          yes("Nativ"),
          partly("Föderiert"),
          partly("Teilweise"),
          partly("Volumes"),
        ],
        say: "In Databricks ist nichts näher an der Arbeit: Tabellen, Notebooks, Spark und Modelle folgen seinen Regeln.",
      },
      {
        name: "Classifyre",
        marks: ["classifyre"],
        reach: [null, rows, rows, rows, rows],
        say: "Classifyre deckt auch ab, was neben Databricks liegt, auf Ihren eigenen Servern. Notebooks und Spark-Jobs regelt es nicht.",
      },
      {
        name: "Seite an Seite",
        marks: ["unity", "classifyre"],
        reach: [yes("Unity Catalog"), yes("Beide möglich"), rows, rows, rows],
        say: "Viele Teams brauchen beides: Unity Catalog für alle, die in Databricks bauen, Classifyre für alle, die über Systeme hinweg lesen.",
      },
    ],
  },
};

export default de;
