import type { DataProductsPageCopy } from "./data-products";

const de: DataProductsPageCopy = {
  meta: {
    title:
      "Open-Source Data Products Plattform (Linux Foundation / Bitol ODPS v1.1 & ODCS v3.2)",
    description:
      "Revisionssichere, selbstprüfende Datenprodukte für höchste Datenqualität: Live-Abfragen und Tabellen aus dbt, Databricks oder Spark unter DSGVO, EU AI Act Art. 10 & EU Data Act für Power BI, Excel, SQL und MCP-KI-Agenten – 100 % Apache-2.0 aus Österreich.",
    keywords: [
      "Data Products Plattform",
      "Revisionssichere Datenprodukte",
      "Datenqualität DACH",
      "DSGVO EU AI Act EU Data Act Data Products",
      "Souveräne Data Governance Open Source",
      "Microsoft Purview Alternative Fabric-frei",
      "Linux Foundation Bitol ODPS v1.1",
      "ODCS v3.2 Durchsetzung",
      "dbt Modelle als Data Products",
      "MCP Server Data Products",
    ],
    breadcrumb: "Data Products",
  },
  hero: {
    eyebrow:
      "REVISIONSSICHERE DATENPRODUKTE · LINUX FOUNDATION / BITOL ODPS v1.1 + ODCS v3.2",
    h1: "Data Products, die sich selbst durchsetzen.",
    lede: "Datenqualität ist die #1-Priorität im DACH-Raum – doch statische Kataloge schützen keine einzige Abfrage. Classifyre ist die 100-%-Apache-2.0-Plattform aus Österreich, die Live-Abfragen sowie bestehende dbt-, Databricks- und Spark-Gold-Tabellen in revisionssichere, selbstprüfende Datenprodukte verwandelt – für Power BI, Excel, SQL und KI-Agenten via MCP, konform mit DSGVO, EU AI Act Art. 10 (2. Dez. 2027) und EU Data Act, ohne Microsoft-Fabric-Zwang.",
    ctaPrimary: "Mit Docker oder Helm starten",
    ctaSecondary: "Dokumentation lesen",
    ctaDemo: "Live-Demo unten ansehen",
    ctaShowcase: "Live-Workspace öffnen",
    pillars: [
      "Datenqualität & Laufzeit-Maskierung",
      "DSGVO · EU AI Act · EU Data Act",
      "Fabric-freie Purview-Alternative",
      "100 % Apache-2.0 · Aus Österreich",
    ],
  },
  problem: {
    marker: "Warum klassische Kataloge scheitern",
    title: "Passive Metadaten schützen keine einzige Abfrage.",
    lede: "Die meisten Datenkataloge liefern passive Metadaten – YAML-Dateien, Glossar-Labels und Wiki-Seiten, die zur Abfragezeit niemand durchsetzt. Standards wie ODCS v3.2 und ODPS v1.1 entfalten ihren Wert erst, wenn die Plattform sie technisch ausführt.",
    cards: [
      {
        num: "01",
        title: "Statische Verträge veralten",
        body: "YAML-Verträge in Git hindern weder Analysten noch KI-Agenten daran, am Dienstagmorgen veraltete, unmaskierte oder nicht freigegebene Daten abzufragen.",
      },
      {
        num: "02",
        title: "Isolierte Pipelines erzwingen Neubau",
        body: "Datenteams sollten niemals 500 bestehende dbt- oder Databricks-Gold-Tabellen in einem Governance-Tool nachbauen müssen, nur um sie im Katalog anzubieten.",
      },
      {
        num: "03",
        title: "Fragile Dashboards & falsches Vertrauen",
        body: "Eine umbenannte Quellspalte zerstört zehn Power-BI-Berichte im Management, während veraltete Tabellen weiterhin grüne „Certified“-Häkchen tragen.",
      },
    ],
  },
  twoWays: {
    marker: "Hier oder extern gebaut",
    title: "Zwei Wege zum Datenprodukt. Ein gesteuerter Katalog.",
    lede: "Führen Sie Live-Abfragen und extern materialisierte Pipeline-Tabellen Seite an Seite unter derselben Masken-Untergrenze, Owner-Freigabe, Zertifizierungsprüfung und Adresse products.<slug>.<port>.",
    liveSql: {
      badge: "IN CLASSIFYRE GEBAUT · LIVE-ABFRAGE",
      title: "Quellenübergreifendes SQL & visueller Canvas – ohne Kopie",
      summary:
        "Verbinden Sie bis zu 8 Datenbanken, Lakehouses und CRMs live in DuckDB, ohne Daten zu bewegen. Ideal für bereichsübergreifende Analysen, Prototyping und kuratierte Sichten.",
      bullets: [
        "Visueller ER- & Ergebnistabellen-Canvas mit bidirektionalem SQL-Editor.",
        "Nur-lesender In-App-KI-Canvas-Chat mit Zeilen-Diff und reload-sicherem Undo.",
        "20-Zeilen-Live-Vorschau mit Ihren eigenen Rechten und Masken vor der Freigabe.",
        "Verketten Sie Data Products aufeinander – auch auf Basis externer Tabellen.",
      ],
    },
    external: {
      badge: "EXTERN GEBAUT · DBT / DATABRICKS / SPARK / AIRFLOW",
      title: "Bestehende Gold-Tabellen ohne Pipeline-Umbau steuern",
      summary:
        "Binden Sie Tabellen aus dbt, Databricks, Spark oder Airflow mit expliziter Spaltenauswahl (kein SELECT *) ein und stellen Sie sie über denselben Katalog bereit.",
      bullets: [
        "Automatische 5-Hop-Spalten-Lineage bis zurück zu den operativen Quelltabellen.",
        "PII-Masken und hart gesperrte Restricted-Felder werden automatisch vererbt.",
        "Stündliche Schema-Drift-Prüfungen erkennen fehlende oder geänderte Spalten und setzen Ports auf Unavailable.",
        "Direkter Verweis auf Ihr dbt-Modell, Notebook oder Repository im ODPS-Standard.",
      ],
    },
    picture: {
      sources: "Ihre gescannten Quellen",
      liveCore: "Live-Abfrage",
      liveCoreSub: "Verknüpft Quellen bei jedem Lesen, ohne Kopie",
      guardCore: "Classifyre",
      guardCoreSub: "Schützt jedes Lesen Ihrer Tabelle",
      guardMasks: "Masken bleiben an",
      guardRows: "Zeilenregeln je Gruppe",
      guardLog: "Jedes Lesen protokolliert",
      readers: "Tools Ihrer Teams",
      readerWorkbench: "SQL-Workbench",
      readerAgents: "KI-Agenten (MCP)",
      pipeline: "Ihre Pipeline",
      pipelineTable: "Ihre Gold-Tabelle",
      liveDescription:
        "Ihre gescannten Datenbanken, Lakehouses und CRMs werden bei jedem Lesen per Live-Abfrage verknüpft, ohne Daten zu kopieren. Masken, Zeilenregeln und das Lese-Protokoll greifen, bevor etwas die SQL-Workbench, DBeaver, psql, Power BI, Excel, Tableau oder KI-Agenten erreicht.",
      externalDescription:
        "Ihre Pipeline, etwa dbt, Databricks, Spark oder Airflow, baut ihre Gold-Tabelle weiter. Classifyre schützt jedes Lesen dieser Tabelle mit denselben Masken, Zeilenregeln und demselben Lese-Protokoll, für dieselben Tools.",
    },
    demoCaption:
      "Wechseln Sie zwischen Live-Abfrage (visueller Join-Canvas) und Built elsewhere (dbt-/Databricks-Gold-Tabelle) – beide erzwingen Masken-Untergrenzen, blockieren Restricted-Felder, holen Owner-Freigaben ein und veröffentlichen unter products.<slug>.<port>.",
  },
  guarantees: {
    marker: "Die 5 Produktionsgarantien",
    title: "Governance, die bei jeder Abfrage greift.",
    lede: "Jede der fünf Garantien läuft direkt in Classifyres Abfrage-Engine, im Lineage-Graphen und im MCP-Gateway – nicht auf Folien oder in manuellen Checklisten.",
    jumpLabel: "Auf dieser Seite",
    items: [
      {
        id: "privacy",
        num: "01",
        short: "Unabschwächbare Masken",
        title: "Unabschwächbare Masken-Untergrenzen & hart gesperrte Felder",
        summary:
          "Spaltenmasken werden strikt von den Quelltabellen vererbt und lassen sich von niemandem abschwächen – und Restricted-Spalten werden in SQL und Lineage vollständig blockiert.",
        bullets: [
          "Fünf join-fähige Maskierungsmodi (geschwärzt, letzte vier, deterministisch gehashte DSGVO-Pseudonymisierung, leer, ausgeblendet) gelten auf jedem nachgelagerten Data Product als verbindliche Untergrenze.",
          "Restricted-Spalten (SVNR, Secrets, streng geschützte Felder) werden in SELECT, SELECT *, WHERE, JOIN, GROUP BY, HAVING, ORDER BY, CTEs und Lineage ohne Preisgabe der Spaltennamen abgelehnt.",
          "Externe Tabellen verlangen explizite Spaltenauswahl (kein SELECT *); vererbte Masken und gesperrte Felder sind direkt im Designer sichtbar.",
        ],
        kind: "screenshot",
        imageSrc: "/marketing/data-products/external-product-designer.webp",
        imageAlt:
          "Classifyre Designer für externe Data Products mit expliziter Spaltenauswahl, vererbten Personal-Data- und Sensitive-Markierungen sowie Link zum dbt-Modell",
        caption:
          "Designer für externe Data Products (EN-Oberfläche): explizite Spaltenauswahl mit vererbten Klassifizierungen und gesperrten sensiblen Feldern.",
      },
      {
        id: "consent",
        num: "02",
        short: "Befristete Freigabe",
        title: "Transparente, befristete Owner-Freigabe & Approve-by-Exception",
        summary:
          "Bevor ein Data Product eine verwaltete Tabelle liest, sieht der zuständige Data Owner exakt Spalten, Masken-Untergrenze, zuständiges Team und Nutzergruppen – und vergibt eine befristete Freigabe.",
        bullets: [
          "Befristete Laufzeiten (90 Tage, 180 Tage, 1 Jahr, maximal 2 Jahre oder bis zum Widerruf) mit automatischer 7-Tage-Erinnerung.",
          "Kleine Korrekturen fragen nicht erneut an; neue Spalten oder der Wechsel des zuständigen Teams lösen automatisch eine erneute Prüfung aus (und pausieren Lesezugriffe bis zur Freigabe).",
          "Delegieren Sie sichere maskierte Standardfälle an den Data Product Consent Reviewer Agent unter 6 harten API-Schranken – oder stoppen Sie Zugriffe sofort über den Fail-Closed-Block-Schalter.",
        ],
        kind: "screenshot",
        imageSrc: "/marketing/data-products/waiting-on-you-consent.webp",
        imageAlt:
          "Classifyre Freigabekarte für konsumierende Data Products mit Partner Deal Pipeline im Status Waiting for approval, verwendeten Spalten, Masken und Approve-/Reject-Schaltflächen",
        caption:
          "Quelltabellen-Owner sehen exakt Spalten, Masken und Team vor der Freigabe – und können konsumierende Data Products sofort sperren.",
      },
      {
        id: "certification",
        num: "03",
        short: "Live-Zertifizierung",
        title: "Sich selbst prüfender Zustand & Live-Zertifizierung",
        summary:
          "Vertrauenssiegel in Classifyre lügen nicht: Veraltet eine Quelle oder driftet ein externes Schema, sinkt der Zustand automatisch und das Certified-Siegel pausiert sich selbst.",
        bullets: [
          "Aktualitäts- und Qualitätsverstöße propagieren automatisch entlang verketteter Data Products – inklusive verständlicher Ursache.",
          "Vorübergehende Upstream-Probleme schalten Certified → Certified · suspended und stellen den Status nach der Behebung automatisch wieder her.",
          "Das Umschalten einer Breaking-Version (v2.0.0) auf Main – oder ein neuer ungeprüfter Input – setzt Certified → Certified · needs review und verlangt eine bewusste menschliche Re-Zertifizierung.",
        ],
        kind: "demo-plus-shot",
        demoMode: "certification",
        demoCaption:
          "Sich selbst prüfende Zertifizierung: Upstream-Ausfälle pausieren das Siegel automatisch (inkl. automatischer Erholung), während Breaking v2.0.0 auf Main eine menschliche Re-Zertifizierung verlangt.",
        imageSrc: "/marketing/data-products/product-certification-health.webp",
        imageAlt:
          "Classifyre Dialog für Lifecycle und Zertifizierung mit aktivem Lebenszyklus sowie den Stufen Standard, Promoted und Certified",
        caption:
          "Lifecycle- & Zertifizierungsdialog für Draft/Active/Deprecated/Retired und die Vertrauensstufen Standard, Promoted und Certified.",
      },
      {
        id: "versioning",
        num: "04",
        short: "Sicheres v2-Versioning",
        title: "Unterbrechungsfreie Schema-Updates & Blast-Radius-Ansicht",
        summary:
          "Prüfen Sie vor jeder Breaking-Änderung alle verbundenen Power-BI-Nutzenden, nachgelagerten Data Products und MCP-Agenten – und veröffentlichen Sie v2 parallel, ohne Montags-Dashboards zu zerstören.",
        bullets: [
          "Die Ansicht „Who uses this“ zeigt Power-BI-/SQL-Verbindungen, MCP-Abfragen und nachgelagerte Datenprodukte der letzten 30 Tage.",
          "Veröffentlichen Sie v2.0.0 parallel unter products.<slug>.<port>_v2_0_0, während bestehende Berichte stabil auf v1.0.0 bleiben.",
          "Schalten Sie v2.0.0 per Klick als Hauptversion frei und kündigen Sie alte Versionen mit automatischen Sunset-Hinweisen (bis 2 Jahre) sauber ab.",
        ],
        kind: "demo-plus-shot",
        demoMode: "versioning",
        demoCaption:
          "Unterbrechungsfreies v2-Rollout: 30-Tage-Blast-Radius prüfen, v2.0.0 parallel unter _v2_0_0 veröffentlichen, auf Main schalten und v1.0.0 sauber abkündigen.",
        imageSrc: "/marketing/data-products/product-versions-blast-radius.webp",
        imageAlt:
          "Classifyre Versionsansicht eines Data Products mit v2.0.0 Main und v1.0.0 Available sowie dem 30-Tage-Blast-Radius-Panel Who uses this",
        caption:
          "Versions-Tab mit parallelen Main- und Available-Ständen sowie 30-Tage-Auswirkungsanalyse.",
      },
      {
        id: "ai-mcp",
        num: "05",
        short: "Persönliches MCP",
        title:
          "Revisionssichere KI ohne statische API-Keys: Persönliches MCP + ODPS-Kontext",
        summary:
          "Sicherheits-Audits 2026 zeigen: 53 % aller MCP-Server nutzen statische Geheimnisse oder geteilte Service-Konten. Jedes Classifyre-Datenprodukt liefert fachliche Anweisungen, Grenzen, Live-Zustand und Zertifizierung im Standard Linux Foundation / Bitol ODPS v1.1 – damit Claude, ChatGPT und Copilot unter dem persönlichen Bearer-Token der Person und EU-AI-Act-Art.-10-konform arbeiten.",
        bullets: [
          "13 MCP-Tools für Data Products (8 Read, 5 Write) ermöglichen Entdeckung, Lesen von Kontext & Grenzen, Vorschauabfragen und automatische Prüfung von Zustand und Abkündigung.",
          "Keine statischen API-Keys oder geteilte Service-Konten: Jede Assistenz nutzt das persönliche Bearer-Token der Person und erbt deren Gruppenrechte, Zeilenfilter und Masken.",
          "Derselbe Dialog stellt persönliche TLS-Zugänge für Power BI, Excel, Tableau, DBeaver und psql neben MCP unter einem lückenlosen Leseprotokoll bereit.",
        ],
        kind: "screenshot",
        imageSrc: "/marketing/data-products/product-connect-dialog.webp",
        imageAlt:
          "Classifyre Dialog Connect a tool für Regional Revenue mit SQL-Reiter (psql, JDBC, ODBC, Power BI, URI) und AI-agent-(MCP)-Reiter",
        caption:
          "Dialog „Connect a tool“: persönliche TLS-Zugänge für Power BI, psql, JDBC/ODBC und KI-Agenten via persönlichem MCP-Token unter einem Audit-Protokoll.",
      },
    ],
  },
  lifecycle: {
    marker: "Design-First-Ablauf",
    title: "Von der Idee zum zertifizierten Data Product – in vier Schritten.",
    lede: "Ersetzen Sie verstreute Anfrage-Tabellen und Ticket-Staus durch einen gemeinsamen Ablauf für Fachbereiche, Data Engineers und Data Owner.",
    steps: [
      {
        num: "01",
        title: "Vorschlagen",
        body: "Jede Person skizziert das gewünschte Data Product (Quellen + Spalten) auf dem Canvas, ohne geschützte Zeilen zu sehen.",
      },
      {
        num: "02",
        title: "Bauen & freigeben",
        body: "Ein Datenteam übernimmt den Vorschlag, verbindet eine Live-Abfrage oder eine dbt-/Databricks-Tabelle und holt die befristete Owner-Freigabe ein.",
      },
      {
        num: "03",
        title: "Zertifizieren & live schalten",
        body: "Qualitäts-, Aktualitäts- und Lineage-Prüfungen laufen durch; das Datenprodukt geht unter products.<slug>.<port> mit ODPS v1.1 + ODCS v3.2 live.",
      },
      {
        num: "04",
        title: "Überall nutzen",
        body: "Teams verbinden Power BI, Excel, Tableau oder psql; KI-Assistenten nutzen dasselbe Produkt über einen gesteuerten MCP-Server.",
      },
    ],
    imageAlt:
      "Classifyre Data-Products-Katalog mit zertifizierten Live-Abfrage-Produkten, externen dbt-Tabellen, Vorschlägen und Sunset-Hinweisen",
    caption:
      "Ein Katalog für alle Stufen: Vorschläge, zertifizierte Live-Abfrage-Produkte, externe dbt-Marts und laufende Abkündigungen auf einen Blick.",
  },
  standards: {
    marker: "Offene Standards & digitale Souveränität",
    title:
      "Natives Linux Foundation / Bitol ODPS v1.1.0 & ODCS v3.2.0 – 100 % Apache-2.0.",
    lede: "Kein proprietäres Metadaten-Silo und keine Enterprise-Paywall. Classifyre implementiert den Linux Foundation AI & Data (Bitol) Open Data Product Standard (ODPS v1.1.0 – klar abgegrenzt vom älteren Sitra-ODPS) sowie ODCS v3.2.0 – belastbar für DSGVO, EU AI Act Art. 10 (2. Dez. 2027) und EU Data Act (B2B-Datenteilung mit Geschäftsgeheimnisschutz). Exportieren Sie Manifeste samt Port-Verträgen als ZIP-Paket oder prüfen Sie Importe per Dry-Run.",
    badge: "Gegen offizielle Linux Foundation / Bitol JSON Schemas validiert",
    proof: [
      {
        stat: "Juli 2026",
        label: "Linux Foundation AI & Data",
        detail:
          "Bitol graduierte als Linux-Foundation-Projekt für ODPS v1.1 und ODCS v3.2.",
      },
      {
        stat: "Adopt-Ring",
        label: "Thoughtworks Tech Radar (Nov. 2026)",
        detail:
          "ODCS im Adopt-Ring (Vol. 35) als etablierter Standard für Datenverträge.",
      },
      {
        stat: "1.800+ Orgs",
        label: "82 Länder · Bitol-Register",
        detail:
          "Unabhängig bestätigte Verbreitung über Europa, Nordamerika und weltweit.",
      },
    ],
    odpsTitle: "product.odps.yaml",
    odpsSummary:
      "Linux Foundation / Bitol ODPS v1.1.0 Data-Product-Manifest (inkl. KI-Kontext)",
    odcsTitle: "contracts/customer_orders.odcs.yaml",
    odcsSummary:
      "Verknüpfter Linux Foundation / Bitol ODCS v3.2.0 Output-Port-Vertrag",
    highlights: [
      "100 % Apache-2.0 Open Source aus Österreich – SSO, Maskierung, Data Products, Bitol ODPS/ODCS, 13 MCP-Tools und Kubernetes-/OpenShift-Helm-Chart vollständig enthalten.",
      "Unterstützt EU Data Act (B2B-Datenteilung unter Schutz von Geschäftsgeheimnissen und PII), DSGVO und EU AI Act Art. 10 durch harte Masken-Untergrenzen und befristete Owner-Freigaben.",
      "Dry-Run-Import (POST /data-products/import-odps) validiert gegen offizielle Linux Foundation / Bitol JSON Schemas und legt ungenehmigte Ports sicher als Entwurf an.",
    ],
    deployTitle:
      "In 2 Minuten lokal testen. Auf Kubernetes oder OpenShift betreiben.",
    deployCta: "Installationsleitfaden",
    docsStandardsCta: "ODPS- & ODCS-Doku lesen",
  },
  comparison: {
    marker: "Laufzeit-Durchsetzung vs. reine Metadaten",
    title:
      "Wie sich Classifyre von Metadaten-Katalogen & Orchestratoren unterscheidet.",
    lede: "Passive Datenkataloge und reine Data-Product-Orchestratoren beschreiben YAML-Verträge, ohne im Abfragepfad zu sitzen; Cloud-Silos enden an der eigenen Hersteller-Grenze. Classifyre setzt Bitol ODPS v1.1 und ODCS v3.2 live bei jedem SQL-, BI- und MCP-Zugriff durch.",
    columns: [
      "Plattform / Kategorie",
      "Open Source",
      "Bitol ODPS / ODCS",
      "Live-Maskierung",
      "Externe Tabellen",
      "Selbstprüfung & v2",
      "Persönliches MCP",
    ],
    legend: {
      full: "Vollständig nativ",
      partial: "Teilweise / Cloud-gebunden / Paywall",
      missing: "Nicht enthalten",
    },
    rows: [
      {
        vendor: "Classifyre",
        subtitle: "Selbst gehostete Laufzeit-Data-Products",
        highlight: true,
        cells: [
          { level: "full", label: "100 % Apache-2.0" },
          { level: "full", label: "ODPS 1.1 + ODCS 3.2" },
          { level: "full", label: "Live-Abfrage + Extern" },
          { level: "full", label: "5-Hop + Drift-Check" },
          { level: "full", label: "Auto-Pause + v2" },
          { level: "full", label: "13 Tools (Nutzer-Token)" },
        ],
      },
      {
        vendor: "Entropy Data · Witboost",
        subtitle: "Metadaten-basierte Data-Product-Orchestratoren",
        highlight: false,
        cells: [
          { level: "partial", label: "Nur CLI / Closed" },
          { level: "full", label: "ODPS / ODCS / DPDS" },
          { level: "missing", label: "Keine Abfrage-/Mask-Engine" },
          { level: "partial", label: "Metadaten / Templates" },
          { level: "partial", label: "Scores / CI-Regeln" },
          { level: "full", label: "Remote / Market Plane" },
        ],
      },
      {
        vendor: "DataHub · OpenMetadata",
        subtitle: "Open-Source-Metadaten-Kataloge",
        highlight: false,
        cells: [
          { level: "partial", label: "Core OSS + SaaS" },
          { level: "partial", label: "1-Wege / teilweise ODCS" },
          { level: "missing", label: "Passiver Katalog" },
          { level: "partial", label: "Nur Metadaten" },
          { level: "partial", label: "Nur Assertions" },
          { level: "full", label: "Katalog-MCP" },
        ],
      },
      {
        vendor: "Collibra · Atlan · Alation",
        subtitle: "Enterprise-SaaS-Kataloge",
        highlight: false,
        cells: [
          { level: "missing", label: "Closed SaaS" },
          { level: "partial", label: "Teilweise ODCS" },
          { level: "partial", label: "Pushdown / Zusatz-SKU" },
          { level: "partial", label: "Nur Metadaten" },
          { level: "partial", label: "Manuelle Zertifikate" },
          { level: "full", label: "2026 MCP" },
        ],
      },
      {
        vendor: "Fabric OneLake · Unity Catalog",
        subtitle: "Cloud-Silos (Purview Data Gov. endet Nov. 2027)",
        highlight: false,
        cells: [
          { level: "partial", label: "Closed / OSS-Teilmenge" },
          { level: "partial", label: "Proprietär / DQX" },
          { level: "partial", label: "Ein-Anbieter-Grenze" },
          { level: "partial", label: "Single-Cloud / Fed." },
          { level: "partial", label: "Preview / Cloud-geb." },
          { level: "partial", label: "Plattform-nativ" },
        ],
      },
    ],
    footnote:
      "Basierend auf öffentlicher Herstellerdokumentation (2026) und unabhängigen ODCS-/ODPS-Audits. Microsoft Purview Data Governance (Unified Catalog & Data Map) endet am 12. November 2027.",
    links: [
      {
        label: "Microsoft Purview Alternative (Nov. 2027)",
        href: "/de/microsoft-purview-alternative/",
      },
      {
        label: "DataHub vs. OpenMetadata vs. Classifyre",
        href: "/de/datahub-openmetadata-comparison/",
      },
    ],
  },
  boundaries: {
    marker: "Klare Grenzen",
    title: "Was Classifyre Data Products leisten – und was bewusst nicht.",
    lede: "Klare Architektur-Grenzen sparen Wochen bei der Evaluierung. Genau hier ordnet sich Classifyre in Ihrer Landschaft ein.",
    items: [
      {
        title: "Interaktive BI, Berichte & KI – kein Multi-TB-Batch-ETL",
        body: "Live-Abfrage-Data-Products laufen in zustandslosen DuckDB-Workern für interaktive BI-, SQL- und KI-Abfragen. Schwere Multi-Terabyte-Batch-Jobs bleiben in dbt, Databricks oder Spark – das fertige Gold-Ergebnis steuern Sie als externes Data Product.",
      },
      {
        title: "Fail-Closed-Sperren gelten für alle Zugriffe über Classifyre",
        body: "Das Sperren einer Quelltabelle stoppt sofort alle Lesezugriffe über Classifyre (Browser-SQL, SQL-Gateway, Power BI und MCP); externe ETL-Pipelines laufen in ihrer eigenen Rechen-Engine weiter, bis sie dort getrennt werden.",
      },
      {
        title:
          "Join-fähige DSGVO-Pseudonymisierung, keine mathematische Anonymisierung",
        body: "Deterministisches Hashing erhält Joins und Distinct Counts ohne Klartext-PII und bietet robuste DSGVO-Pseudonymisierung – ersetzt jedoch keine formale k-Anonymität oder Differential Privacy.",
      },
      {
        title: "YAML-Importe schwächen niemals Live-Sicherheitsregeln",
        body: "Der Import eines ODPS- oder ODCS-Manifests vergibt niemals Leserechte, schwächt keine vererbten Masken ab, umgeht keine Zeilenfilter und überspringt keine Owner-Freigabe. Schutzregeln kommen immer live aus dem Workspace.",
      },
    ],
  },
  faq: {
    marker: "Häufige Fragen",
    title:
      "Klare Antworten für CDOs, Datenarchitekten und Datenschutzbeauftragte.",
    lede: "",
    items: [
      {
        q: "Was ist der Unterschied zwischen einer verwalteten Tabelle und einem Data Product in Classifyre?",
        a: "Eine verwaltete Tabelle (Governed Asset) versieht eine einzelne Quelltabelle mit Verantwortung, Klassifizierungen, Zeilenfiltern, Spaltenmasken und einem ODCS-v3.2-Vertrag. Ein Data Product bündelt eine oder mehrere Tabellen – per Live-Abfrage oder extern in dbt/Databricks/Spark gebaut – unter einer versionierten Adresse products.<slug>.<port> mit befristeter Owner-Freigabe, strikter Masken-Vererbung, sich selbst prüfender Zertifizierung, Blast-Radius-Sicht und ODPS-v1.1-Manifest inkl. KI-Kontext.",
      },
      {
        q: "Müssen wir von dbt, Databricks, Spark oder Airflow weg migrieren?",
        a: "Nein. Schwere Transformationen bleiben in dbt, Databricks, Spark oder Airflow. Binden Sie jede gescannte Gold-Tabelle als externes Data Product („Built elsewhere“) mit expliziter Spaltenwahl ein: Classifyre verfolgt bis zu 5 Hops Spalten-Lineage zurück, vererbt Masken und Restricted-Sperren automatisch, prüft stündlich auf Schema-Drift und stellt die Tabelle im selben Katalog wie Live-Abfrage-Produkte bereit.",
      },
      {
        q: "Wie setzt Classifyre Bitol ODPS v1.1 und ODCS v3.2 zur Laufzeit durch?",
        a: "Statt YAML als passive Dokumentation zu behandeln, erzeugt Classifyre jedes ODPS-v1.1.0-Manifest und jeden verknüpften ODCS-v3.2.0-Port-Vertrag direkt aus dem Live-Zustand des Workspaces – und setzt Spaltenmasken, Restricted-Sperren, Zeilenfilter, Qualitätsregeln und Aktualitätsziele bei jeder Abfrage in DuckDB und im MCP-Gateway durch. Jeder Export wird gegen die offiziellen Bitol JSON Schemas geprüft.",
      },
      {
        q: "Wie greifen KI-Agenten wie Claude, ChatGPT und Copilot sicher per MCP auf Data Products zu?",
        a: "Jede Person verbindet ihre KI-Assistenz mit einem persönlichen MCP-Bearer-Token (ohne geteilte Service-Konten). Über 13 MCP-Tools entdeckt die Assistenz zertifizierte Data Products, liest strukturierte ODPS-Anweisungen, Grenzen, Live-Zustand sowie Zertifizierungsstatus und führt SQL exakt unter den Gruppenrechten, Zeilenfiltern und Masken der Person aus – jeder Zugriff wird im MCP-Kanal protokolliert.",
      },
      {
        q: "Was passiert, wenn Quelldaten veralten oder sich ein externes Schema ändert?",
        a: "Prüfungen laufen nach jedem Scan, bei Maskenänderungen durch Stewards und stündlich. Verfehlt eine Quelltabelle ihr Aktualitäts- oder Qualitätsziel, wechseln nachgelagerte Data Products automatisch auf Degraded und ihr Siegel pausiert auf Certified · suspended (und erholt sich nach Behebung automatisch). Fehlt eine gebundene Spalte einer externen Tabelle oder entsteht eine Restricted-Abhängigkeit, wird der Port sofort Unavailable.",
      },
      {
        q: "Wie verhindert sicheres Versioning, dass Schema-Änderungen Power-BI-Dashboards zerstören?",
        a: "Vor einer Breaking-Änderung zeigt die Ansicht „Who uses this“ alle Power-BI-/SQL-Verbindungen, MCP-Abfragen und nachgelagerten Data Products der letzten 30 Tage. Beim Veröffentlichen von v2.0.0 bleibt v1.0.0 standardmäßig Main, während v2 parallel unter products.<slug>.<port>_v2_0_0 bereitsteht. Nach der Prüfung schalten Sie v2 per Klick auf Main um und planen einen Sunset (bis 2 Jahre) für v1.",
      },
      {
        q: "Wie skaliert Owner-Freigabe ohne Ticket-Flut für Data Stewards?",
        a: "Quelltabellen-Owner sehen exakt Spalten, Masken-Untergrenze, zuständiges Team und Zielgruppen auf einer Karte und erteilen eine befristete Freigabe (90 Tage bis 2 Jahre). Kleine Änderungen fragen nicht erneut an – nur neue Spalten, Ablauf oder ein Teamwechsel lösen eine neue Prüfung aus. Sichere maskierte Standardfälle lassen sich an den Data Product Consent Reviewer Agent unter 6 harten API-Schranken delegieren.",
      },
      {
        q: "Gibt es eine Enterprise-Paywall oder sind alle Data-Product-Funktionen Open Source?",
        a: "Alle Data-Product-Funktionen – visueller Live-Abfrage-Canvas, In-App-KI-Canvas-Chat, externe Data Products (dbt/Databricks/Spark), strikte Masken-Untergrenzen, Restricted-Sperren, Owner-Freigabe, Approve-by-Exception-Agenten, sicheres Versioning, Bitol ODPS v1.1 & ODCS v3.2 Export/Import, SQL-/BI-Gateway, MCP-Server und Kubernetes-/OpenShift-Helm-Chart – sind 100 % Apache-2.0 Open Source ohne Nutzerlizenzen.",
      },
    ],
  },
  bottomCta: {
    marker: "Bereit für Ihre eigene Infrastruktur",
    title: "Data Products dort steuern, wo Ihre Daten bereits liegen.",
    lede: "Testen Sie lokal mit einem Docker-Befehl, lesen Sie das komplette 7-seitige Data-Products-Handbuch oder stellen Sie unseren Entwicklern Fragen zu Ihrer dbt-, Databricks-, Power-BI-, Purview- oder MCP-Umgebung.",
    primary: "Open Source einsetzen",
    secondary: "Data-Products-Doku lesen",
    tertiary: "Frage stellen",
    showcase: "Live-Workspace öffnen",
    caseStudy: "Fallbeispiel lesen",
  },
};

export default de;
