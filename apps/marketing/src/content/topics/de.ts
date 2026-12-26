import { docs } from "@site/src/lib/site";

import type { TopicChrome, TopicCopy, TopicId } from "./types";

export const deChrome: TopicChrome = {
  home: "Start",
  chip: "Souveräne Data-Governance-Plattform",
  marks: {
    points: "So funktioniert es",
    detail: "In der Praxis",
    architecture: "Architekturvergleich",
    scorecard: "Funktionsvergleich",
    tradeoffs: "Stärken & ehrliche Grenzen",
    decision: "Entscheidungshilfe",
    compare: "Detailvergleich",
    notDo: "Abgrenzung",
    run: "Betrieb & Zusammenarbeit",
    faq: "Häufige Fragen",
    related: "Weiterlesen",
  },
  runTitle: "Auf Ihrer eigenen Infrastruktur betreiben",
  runBody:
    "Lokal mit einem Docker-Container evaluieren oder mit Helm produktiv auf Kubernetes und OpenShift betreiben. 100 % Open Source (Apache-2.0) – Ihre Daten bleiben in Ihrem Netz.",
  runDocs: "Installationsleitfaden",
  runKubernetes: "Kubernetes-Doku",
  runOpenshift: "OpenShift-Doku",
  tailoringTitle: "Fragen zu Ihrer Umgebung?",
  tailoringBody:
    "Wenn Sie Classifyre evaluieren und Ihre Quellen, Ihr Identity Provider oder Ihre Infrastruktur nicht ganz zur Dokumentation passen, schreiben Sie uns. Wir beantworten gern Fragen und hören von Umgebungen, die wir noch nicht kennen.",
  tailoringCta: "Kontakt aufnehmen",
  relatedTitle: "Weitere Vergleiche & Leitfäden",
  faqTitle: "Häufige Fragen",
  sourcesLabel: "Quellen",
};

const accessGovernance: TopicCopy = {
  id: "data-access-governance",
  name: "Berechtigungskonzept umsetzen",
  metaTitle: "Berechtigungskonzept umsetzen: Souveräne Data Governance",
  metaDescription:
    "Setzen Sie Ihr Berechtigungskonzept auf 40+ Systemen durch: AD-Gruppen, Zeilenfilter, mehrstufige Spaltenmaskierung, SQL/BI-Zugriff und lückenlose Protokollierung unter Apache-2.0.",
  keywords: [
    "Souveräne Data-Governance-Plattform",
    "Souveräne Data Governance",
    "Berechtigungskonzept umsetzen",
    "Datenzugriff steuern",
    "Rollen- und Rechtekonzept",
    "Zeilenfilter",
    "Datenmaskierung",
    "On-Premises Data Governance",
  ],
  h1: "Berechtigungskonzept umsetzen: auf den Daten, nicht nur auf Papier",
  lede: "Ein Berechtigungskonzept legt fest, wer welche Daten sehen darf – und erst die technische Durchsetzung macht es wirksam. Classifyre integriert sich mit Ihren bestehenden Datenbanken, Lakehouses und Ihrem Verzeichnisdienst, um Gruppenrechte, Zeilenfilter und Spaltenmaskierung für SQL, Power BI, Excel, ODBC und Datenprodukte durchzusetzen.",
  demo: "access",
  demoCaption:
    "Verzeichnisgruppen auf Freigaben abgebildet: Regionen sehen eigene Zeilen, Finanzen erhalten befristeten Klartext.",
  mascot: "looking-at-you",
  mascotAlt: "Classifyre Berechtigungskonzept Übersicht",
  pointsTitle: "So setzt Classifyre Ihr Berechtigungskonzept durch",
  points: [
    {
      title: "Gruppen direkt aus Ihrem Verzeichnis",
      body: "Binden Sie Entra ID, Active Directory, Okta oder OIDC/SAML an. Berechtigungen gelten stets für Gruppen – wechselt jemand die Abteilung, passt sich der Zugriff bei der nächsten Anmeldung automatisch an.",
      href: docs.directory,
      linkLabel: "Firmenverzeichnis anbinden",
    },
    {
      title: "Zeilenfilter pro Gruppe",
      body: "Zeilenfilter zeigen jeder Gruppe ausschließlich die Zeilen ihrer Regel (z. B. Region, Bezirk oder Gesellschaft) und sperren im Zweifel geschlossen.",
      href: docs.rowFilters,
      linkLabel: "Gefilterte Zeilen",
    },
    {
      title: "Mehrstufige Spaltenmaskierung",
      body: "Personenbezogene und sensible Spalten werden geschwärzt, auf die letzten vier Stellen gekürzt, deterministisch gehasht (DSGVO-Pseudonymisierung), geleert oder verborgen – auf Originaltabellen und geteilten Datenprodukten.",
      href: docs.masking,
      linkLabel: "Maskierte und ausgeblendete Spalten",
    },
    {
      title: "Nachvollziehbares SQL-Audit-Protokoll",
      body: "Jeder Tabellenlesezugriff per SQL protokolliert angemeldete Person, Tabelle oder Data Product, Zeitpunkt und Kanal: SQL-Editor, Export, Power BI, Excel, ODBC oder KI-Agent über MCP.",
      href: docs.whoMayQuery,
      linkLabel: "Wer was abfragen darf",
    },
  ],
  detail: {
    title: "Die Lücke zwischen Dokument und produktiver Datenbank schließen",
    paragraphs: [
      "Fast jede Organisation besitzt ein dokumentiertes Rollen- und Rechtekonzept. In der Praxis liegen die Daten jedoch verteilt über relationale Datenbanken, Iceberg- und Delta-Lakehouses sowie Dateiablagen – jedes System mit eigenen Logins. Zugriff wird per Ticket und CSV-Export gelöst, und im Audit lässt sich kaum belegen, wer welche Daten gelesen hat.",
      "Classifyre schließt diese Lücke ohne Systemwechsel. Gruppen bleiben in Ihrem Verzeichnisdienst, Detektoren klassifizieren sensible und fachspezifische Spalten direkt an der Quelle, und jede Abfrage in Power BI, Excel, SQL oder über ein veröffentlichtes Data Product durchläuft dieselben Zeilenfilter, Masken und SQL-Leseprotokolle.",
      "Das unterstützt die DSGVO-Grundsätze Datenminimierung, Rechenschaftspflicht (Art. 5) und Datenschutz durch Technikgestaltung (Art. 25) sowie NIS2 und DORA. Keine Software ersetzt organisatorische Verantwortung – aber technische Durchsetzung und vollständige Protokolle machen Compliance belegbar.",
    ],
  },
  notDo: {
    title: "Abgrenzung & Durchsetzung im Produktivbetrieb",
    body: "Classifyre regelt alle Zugriffe, die über Classifyre laufen (SQL-Arbeitsbereich, Power BI/Excel/ODBC-Gateway, Exporte, geteilte Datenprodukte und MCP). Im Produktivbetrieb schließen Organisationen direkte Umgehungen, indem direkte Analysten-DB-Logins entzogen und Lese-Ports netzwerkseitig auf das dedizierte Classifyre-Servicekonto beschränkt werden – so laufen BI, SQL und KI-Agenten ausschließlich über das Classifyre-TLS-Gateway. Classifyre ersetzt weder Ihr IAM noch Ihre ETL-Tools.",
  },
  faq: [
    {
      q: "Was ist ein technisch durchgesetztes Berechtigungskonzept?",
      a: "Statt Zugriffsregeln nur im Wiki zu dokumentieren, werden Gruppenrechte, Zeilenfilter, Spaltenmasken und Freigabeprozesse direkt bei jeder Abfrage erzwungen und revisionssicher protokolliert.",
    },
    {
      q: "Unterstützt Classifyre RBAC und ABAC?",
      a: "Ja. Rechte werden an Verzeichnisgruppen und Rollen vergeben (RBAC), während Zeilenregeln und Spaltenklassifizierungen dynamisch bestimmen, welche Zeilen sichtbar und wie Spalten maskiert sind (ABAC).",
    },
    {
      q: "Müssen Benutzer in Classifyre doppelt gepflegt werden?",
      a: "Nein. Verbinden Sie Entra ID, Active Directory, Okta oder OIDC/SAML, um Gruppen automatisch zu synchronisieren. Änderungen greifen bei der nächsten Anmeldung.",
    },
  ],
  related: [
    "automated-data-governance",
    "delta-sharing-alternative",
    "immuta-alternative",
  ],
};

const immuta: TopicCopy = {
  id: "immuta-alternative",
  name: "Classifyre vs. Immuta",
  metaTitle: "Classifyre vs. Immuta: Ehrlicher Architekturvergleich (2026)",
  metaDescription:
    "Objektiver Architekturvergleich zwischen Classifyre und Immuta: Cloud-Warehouse-Pushdown vs. quellübergreifende souveräne Data Governance, Stärken, Grenzen und Entscheidungshilfe.",
  keywords: [
    "Immuta Alternative",
    "Classifyre vs Immuta",
    "Open Source Immuta Alternative",
    "Data Governance Open Source",
    "dynamische Datenmaskierung Open Source",
    "On-Premises Data Governance",
  ],
  h1: "Classifyre vs. Immuta: ein ehrlicher Architekturvergleich",
  lede: "Immuta ist eine etablierte kommerzielle Plattform, die Zugriffsrichtlinien nativ in Cloud-Data-Warehouses wie Snowflake und Databricks durchsetzt. Classifyre ist eine 100 % Open-Source-Plattform (Apache-2.0) für den Eigenbetrieb, die On-Premises-Datenbanken, Lakehouses (Iceberg, Delta, Parquet), Dateien und BI-Werkzeuge unter einer Schicht vereint. Beide lösen echte Probleme – mit klar unterschiedlichen Stärken und Grenzen.",
  demo: "mask",
  demoCaption:
    "Classifyre klassifiziert Spalten direkt an der Quelle und wendet Zeilenfilter sowie mehrstufige Masken pro Gruppe an.",
  mascot: "looking-at-you",
  mascotAlt: "Classifyre vs. Immuta Vergleich",
  pointsTitle: "Zentrale Architekturunterschiede",
  points: [
    {
      title: "Quellübergreifende Abfrageschicht vs. Warehouse-Pushdown",
      body: "Immuta übersetzt Richtlinien in native Regeln innerhalb unterstützter Cloud-Plattformen (Snowflake, Databricks, Redshift, BigQuery). Classifyre setzt Zeilenfilter und Spaltenmasken in der eigenen Abfrageschicht über 40+ heterogene Quellen durch – inklusive On-Premises PostgreSQL, MySQL, ODBC, Parquet/Iceberg/Delta und geteilter Datenprodukte.",
      href: docs.dataQuery,
      linkLabel: "So funktionieren Classifyre-Abfragen",
    },
    {
      title: "Integrierte flexible Detektoren vs. Cloud-Plattform-Discovery",
      body: "Classifyre kombiniert fertige PII- und Secret-Pakete mit eigenen Geschäftsdetektoren (Regex, Python-Code, lokale CPU-KI-Extraktion und private LLMs) über Tabellen und unstrukturierte Dokumente hinweg – und steuert damit die Maskierung automatisch.",
      href: docs.detectors,
      linkLabel: "Detektoren ansehen",
    },
    {
      title: "100 % Apache-2.0 Open Source vs. kommerzielle SaaS-Lizenz",
      body: "Alle Funktionen in Classifyre – SSO, Rollen, Zeilenfilter, dynamische Maskierung, SQL/BI-Gateway, Datenprodukte und Audit-Log – sind Apache-2.0 ohne Nutzerlizenzen. Immuta erfordert einen kommerziellen Lizenzvertrag.",
      href: docs.deployment,
      linkLabel: "Selbst betriebenes Deployment",
    },
    {
      title: "Integriertes BI-Gateway & Datenprodukt-Anfragen",
      body: "Classifyre bietet persönliche, befristete PostgreSQL-/ODBC-Verbindungen für Power BI, Excel und Tableau sowie einen Anfrageprozess in Alltagssprache für neue Live- oder Delta-Datenprodukte.",
      href: docs.sqlConnections,
      linkLabel: "SQL- & BI-Verbindungen",
    },
  ],
  detail: {
    title:
      "Der Kern-Trade-off: Nativer Cloud-Pushdown vs. universelle Open-Source-Schicht",
    paragraphs: [
      "Die Wahl zwischen Immuta und Classifyre hängt vor allem davon ab, wo Ihre Daten liegen und wie Teams darauf zugreifen. Immutas größte Stärke ist die tiefe native Integration in große Cloud-Datenplattformen: Wenn 95 % Ihrer Analyse-Workloads in Snowflake und Databricks laufen und Data Scientists dort direkt Spark- oder SQL-Jobs ausführen, erzwingt Immutas Pushdown Richtlinien ohne zusätzlichen Abfrage-Hop.",
      "Classifyre ist für die Realität gebaut, die die meisten europäischen und internationalen Unternehmen sowie Behörden vorfinden: Daten verteilt über On-Premises-Datenbanken (PostgreSQL, MySQL, Oracle, SQL Server), S3-/Azure-/GCS-Buckets mit Parquet, Iceberg und Delta, Databricks sowie Wikis und Dateien – oft verbunden mit strengen Anforderungen an Datensouveränität, Kubernetes/OpenShift und Open-Source-Beschaffung.",
      "Beide Ansätze haben klare Grenzen. Da Classifyre keine Policies in die interne Compute-Engine von Snowflake oder Databricks schiebt, gelten für direkte Warehouse-Logins außerhalb von Classifyre die dortigen Rechte. Umgekehrt vereinheitlicht Immuta weder On-Premises-Datenbanken, rohe Parquet-/Iceberg-Dateien und unstrukturierte Wikis noch lässt es sich lizenzfrei als Open Source betreiben.",
    ],
  },
  comparison: {
    title: "Classifyre vs. Immuta: Technischer Vergleich",
    asOf: "Stand November 2026 nach öffentlicher Herstellerdokumentation.",
    columns: { aspect: "Kriterium", them: "Immuta", us: "Classifyre" },
    architecture: {
      title: "Wie die Durchsetzung technisch funktioniert",
      lede: "Immuta schiebt Richtlinien in unterstützte Cloud-Warehouses. Classifyre setzt Regeln in einer selbst betriebenen Governance- und Abfrageschicht über die gesamte Datenlandschaft durch.",
      them: {
        name: "Immuta",
        badge: "Nativer Cloud-Pushdown · Kommerziell",
        flow: [
          {
            step: "01 · Richtlinien-Design",
            detail:
              "Zentrale ABAC/RBAC-Richtlinien in Immuta SaaS oder Self-Managed Control Plane",
          },
          {
            step: "02 · Native Übersetzung",
            detail:
              "Richtlinien werden in Snowflake, Databricks, Redshift oder BigQuery ausgespielt",
          },
          {
            step: "03 · Warehouse-Ausführung",
            detail:
              "Nutzer fragen direkt das Cloud-Warehouse ab; dieses wendet Masken & Filter an",
          },
        ],
        takeaway:
          "Optimal, wenn Workloads nativ innerhalb unterstützter Cloud-Warehouses (Snowflake, Databricks) ohne zusätzlichen Hop laufen.",
      },
      us: {
        name: "Classifyre",
        badge: "Quellübergreifende Governance-Schicht · Apache-2.0",
        flow: [
          {
            step: "01 · Verbinden & klassifizieren",
            detail:
              "Liest 40+ On-Prem-DBs, Iceberg/Delta/Parquet-Lakes, Buckets und eigene Quellen direkt an der Quelle",
          },
          {
            step: "02 · Gruppenrechte & Masken",
            detail:
              "Verzeichnisgruppen (Entra ID, AD, Okta) steuern Zeilenfilter, Spaltenmasken und Datenprodukte",
          },
          {
            step: "03 · Kontrollierte Nutzung",
            detail:
              "Abfragen über SQL, Power BI, Excel, ODBC, MCP oder Data Products – jeder SQL-Tabellenlesezugriff protokolliert",
          },
        ],
        takeaway:
          "Optimal bei heterogenen On-Prem- und Cloud-Quellen, Open-Source-/Souveränitätsanforderungen sowie einheitlicher BI- und Datenprodukt-Governance.",
      },
    },
    scorecard: {
      title: "Funktionsvergleich auf einen Blick",
      lede: "Eine objektive Einordnung über acht Architekturdimensionen – inklusive der Bereiche, in denen Immuta stärker ist.",
      items: [
        {
          dimension: "Open-Source-Transparenz & keine Lizenzbindung",
          them: { level: "none", label: "Closed Source · kommerziell" },
          us: { level: "native", label: "100 % Apache-2.0" },
        },
        {
          dimension:
            "Nativer Policy-Pushdown in Snowflake- / Databricks-Compute",
          them: { level: "native", label: "Nativer Pushdown" },
          us: { level: "none", label: "Nur über Classifyre-Zugriff" },
        },
        {
          dimension:
            "Heterogene & On-Prem-Quellen (Postgres, MySQL, ODBC, Iceberg, Dateien)",
          them: { level: "partial", label: "Fokus Cloud-Warehouses" },
          us: { level: "native", label: "40+ & eigene Konnektoren" },
        },
        {
          dimension: "Dynamische Spaltenmaskierung & Zeilenfilter",
          them: { level: "native", label: "Ausgereiftes ABAC & Masking" },
          us: { level: "native", label: "5 Maskenarten + Zeilenfilter" },
        },
        {
          dimension:
            "Standard- + eigene KI/ML/Regex/Python-Detektoren (Tabellen & Dokumente)",
          them: { level: "supported", label: "Cloud-Plattform-Discovery" },
          us: { level: "native", label: "PII, Secrets, lokale KI & LLM" },
        },
        {
          dimension:
            "Power-BI-, Excel- & ODBC-Gateway ohne geteilte Passwörter",
          them: { level: "partial", label: "Über das jeweilige Warehouse" },
          us: { level: "native", label: "Persönlicher TLS-Endpunkt" },
        },
        {
          dimension: "Visuell gebaute Datenprodukte",
          them: {
            level: "supported",
            label: "Marketplace / Zugriffs-Workflows",
          },
          us: { level: "native", label: "Vorschläge + Live-Data-Products" },
        },
        {
          dimension:
            "Air-Gapped, On-Premises & OpenShift / Kubernetes Eigenbetrieb",
          them: {
            level: "partial",
            label: "SaaS-Fokus, Enterprise Self-Managed",
          },
          us: { level: "native", label: "Docker, K8s & OpenShift offline" },
        },
      ],
    },
    tradeoffs: {
      title: "Stärken und ehrliche Grenzen – auf beiden Seiten",
      lede: "Gute Architekturentscheidungen brauchen Klarheit darüber, was jedes System stark macht – und wo seine Grenzen liegen.",
      themPros: {
        heading: "Wo Immuta stark ist",
        items: [
          "Tiefer nativer Policy-Pushdown in Snowflake, Databricks, Redshift, Starburst und BigQuery – wirksam auch bei direkten Notebooks und Warehouse-Abfragen.",
          "Jahrelange Reife bei ABAC-Richtlinien, zweckgebundenen Zugriffen und großen Cloud-Warehouse-Umgebungen.",
          "Managed-SaaS-Angebot reduziert eigenen Betriebsaufwand für Teams, die vollständig auf US-Cloud-Datenplattformen setzen.",
        ],
      },
      themCons: {
        heading: "Wo Immuta an Grenzen stößt",
        items: [
          "Proprietäre, geschlossene Software mit hohen kommerziellen Lizenzkosten und Herstellerbindung.",
          "Stark auf große Cloud-Datenplattformen fokussiert; weniger geeignet für heterogene On-Premises-Datenbanken, rohe Parquet-/Iceberg-Dateien, Wikis oder Air-Gapped-Netze.",
          "Kein einheitliches quellübergreifendes SQL-/BI-Gateway und keine eigene Pipeline für lokale CPU-KI- oder Python-Detektoren auf unstrukturierten Daten.",
        ],
      },
      usPros: {
        heading: "Wo Classifyre stark ist",
        items: [
          "100 % Open Source unter Apache-2.0 – prüfbarer Code, keine Lizenzkosten pro Nutzer und keine gesperrten Enterprise-Stufen.",
          "Vereint 40+ heterogene Quellen (On-Prem-DBs, Iceberg, Delta, Parquet, Databricks, S3/Azure/GCS, Wikis, eigene Systeme) unter einer Maskierungs-, Zeilenfilter- und Audit-Schicht.",
          "Kombiniert fertige PII-/Secret-Pakete mit eigenen Geschäftsdetektoren (Regex, Python, lokale CPU-KI-Extraktion, private LLMs), persönlichen Power-BI-/Excel-/ODBC-Verbindungen und fachlichen Datenprodukt-Anfragen.",
          "Läuft überall – Docker, Kubernetes, OpenShift, abgeschottet On-Premises oder in Ihrer eigenen Cloud – bei voller Datensouveränität.",
        ],
      },
      usCons: {
        heading: "Ehrliche Grenzen von Classifyre",
        items: [
          "Schiebt keine Maskierungsrichtlinien in interne Snowflake- oder Databricks-Compute-Engines; direkte Zugriffe an Classifyre vorbei folgen den Rechten des Zielsystems.",
          "Quellübergreifendes SQL läuft in Classifyre-Abfrage-Workern (DuckDB) – sehr stark für zig Millionen Zeilen, aber kein Ersatz für Petabyte-Spark- oder Snowflake-ETL-Cluster.",
          "Jüngeres Projekt mit kleinerem Partner-Ökosystem als ein seit Jahren etablierter kommerzieller Anbieter.",
        ],
      },
    },
    chooseWhen: {
      title: "Entscheidungshilfe: Immuta oder Classifyre?",
      them: {
        heading: "Wählen Sie Immuta, wenn …",
        items: [
          "nahezu alle analytischen Daten bereits in Snowflake, Databricks oder BigQuery liegen.",
          "Nutzer direkt in diesen Cloud-Plattformen umfangreiche Notebooks oder Compute-Jobs mit zentralem Policy-Pushdown ausführen müssen.",
          "Sie einen kommerziellen SaaS-Anbieter gegenüber selbst betriebener Open-Source-Software bevorzugen.",
        ],
      },
      us: {
        heading: "Wählen Sie Classifyre, wenn …",
        items: [
          "Ihre Daten über On-Premises-Datenbanken, Iceberg-/Delta-/Parquet-Lakes, Object Storage und SaaS-Systeme verteilt sind.",
          "Sie 100 % Open Source (Apache-2.0), keine Nutzerlizenzen sowie volle Datensouveränität auf Kubernetes, OpenShift oder On-Premises verlangen.",
          "Sie Erkennung, eigene Detektoren, mehrstufige Maskierung, persönlichen Power-BI-/Excel-/ODBC-Zugriff und Datenprodukte in einer Plattform suchen.",
        ],
      },
    },
    rows: [
      {
        aspect: "Lizenz",
        them: "Kommerziell proprietär",
        us: "Apache-2.0 Open Source (alle Funktionen enthalten)",
      },
      {
        aspect: "Betriebsmodell",
        them: "Immuta SaaS oder kommerziell Self-Managed",
        us: "Eigenbetrieb auf Docker, Kubernetes & OpenShift – On-Prem, Private Cloud oder AWS/Azure/GCP; offline-fähig",
      },
      {
        aspect: "Durchsetzung",
        them: "Nativer Policy-Pushdown in Snowflake, Databricks, Redshift, BigQuery, Starburst",
        us: "Abfragezeit-Durchsetzung in Classifyre über Datenbanken, Iceberg, Delta, Parquet, ODBC und Datenprodukte",
      },
      {
        aspect: "Unterstützte Quellen",
        them: "Große Cloud-Data-Warehouses & Lakehouses",
        us: "40+ strukturierte & unstrukturierte Quellen (PostgreSQL, MySQL, Databricks, ODBC, Iceberg, Delta, S3/Azure/GCS, Wikis) + eigene Plugins",
      },
      {
        aspect: "Erkennung & Klassifizierung",
        them: "Erkennung sensibler Daten in angebundenen Cloud-Plattformen",
        us: "Standard-PII & Secrets + eigene Regex-, Python-, lokale CPU-KI-Extraktions-, Bild-/Textklassifikations- und private LLM-Detektoren",
      },
      {
        aspect: "Maskierung & Zeilenfilter",
        them: "Dynamische Maskierung, Differential Privacy, ABAC-Zeilenfilter",
        us: "5 Maskenarten (geschwärzt, letzte vier, deterministischer Hash, leer, verborgen) + geschlossene Gruppen-Zeilenfilter",
      },
      {
        aspect: "BI- & SQL-Zugriff",
        them: "BI-Werkzeuge verbinden sich mit dem zugrundeliegenden Cloud-Warehouse",
        us: "Integriertes PostgreSQL-/ODBC-TLS-Gateway mit persönlichen, befristeten Verbindungen für Power BI, Excel, Tableau & MCP",
      },
      {
        aspect: "Datenprodukte & Teilen",
        them: "Marketplace-Zugriffsprozesse auf angebundenen Plattformen",
        us: "Datenprodukte mit eingebauter Freigabe und vererbten Masken",
      },
      {
        aspect: "Lizenz & Kosten",
        them: "Kommerzielle Enterprise-Subskription",
        us: "100 % Apache-2.0, keine Nutzerlizenzen und keine gesperrten Stufen; selbst betrieben durch Ihr Team oder Ihren Integrator, Community-Support auf GitHub",
      },
    ],
    note: "Herstellerfunktionen ändern sich laufend; prüfen Sie den aktuellen Stand in der offiziellen Immuta-Dokumentation. Fachliche Korrekturen gerne an contact@classifyre.com.",
    sources: [
      {
        label: "Immuta: Deployment-Optionen",
        href: "https://documentation.immuta.com/configure-integration/deployment-options/",
      },
      {
        label: "Immuta: Unterstützte Datenplattformen",
        href: "https://documentation.immuta.com/configure-integration/data-platforms/",
      },
      {
        label: "Classifyre: SQL, Maskierung & geteilte Datasets",
        href: docs.dataQuery,
      },
      {
        label: "Classifyre: Detektor-Referenz",
        href: docs.detectors,
      },
    ],
  },
  notDo: {
    title:
      "Was Classifyre nicht tut – und wie Umgehung im Betrieb verhindert wird",
    body: "Classifyre schiebt keine Maskierungsrichtlinien in interne Snowflake-, Redshift- oder Databricks-Compute-Engines. Im Produktivbetrieb stellen Organisationen die lückenlose Durchsetzung sicher, indem direkte Analysten-Logins auf Quelldatenbanken entzogen und Netzwerkzugriffe auf das Classifyre-Servicekonto beschränkt werden – sodass Power BI, Excel, SQL und MCP-Agenten ausschließlich über das TLS-Gateway zugreifen.",
  },
  faq: [
    {
      q: "Kann Classifyre Immuta ersetzen, wenn wir On-Premises PostgreSQL, Iceberg und Power BI nutzen?",
      a: "Ja – genau dafür ist Classifyre gebaut. Es verbindet sich direkt mit On-Premises-Datenbanken, Iceberg-/Delta-/Parquet-Speichern und Ihrem Verzeichnis (Entra ID / AD / Okta), setzt Zeilenfilter und Spaltenmasken durch und bedient Power BI sowie Excel über persönliche Verbindungen ohne kommerzielle Lizenzkosten.",
    },
    {
      q: "Was, wenn wir Snowflake oder Databricks intensiv für Notebooks nutzen?",
      a: "Wenn Richtlinien direkt innerhalb von Snowflake-Worksheets oder Databricks-Spark-Notebooks greifen müssen, ist Immutas nativer Pushdown genau dafür ausgelegt. Classifyre passt besser, wenn Open-Source-Governance über heterogene Quellen, On-Premises-Daten, eigene Detektoren und BI-/Datenprodukt-Zugriff benötigt wird.",
    },
    {
      q: "Lassen sich bestehende Richtlinien aus Immuta übernehmen?",
      a: "Nicht per automatischem Ein-Klick-Export. In der Praxis starten Teams mit der automatischen Klassifizierung (die sensible Spalten standardmäßig maskiert), bilden Verzeichnisgruppen ab und setzen Zeilenfilter sowie Klartext-Freigaben. Auf Wunsch begleiten wir die Architekturabbildung individuell nach Vereinbarung.",
    },
    {
      q: "Wie vergleichen sich die Kosten bei 500+ Nutzern?",
      a: "Die Classifyre-Kernplattform steht zu 100 % unter Apache-2.0 ohne Nutzer- oder Sitzplatzlizenzen. Ihre Kosten sind die Infrastruktur, auf der es läuft, und die Zeit, die Ihr Team oder Ihr Integrator für den Betrieb aufwendet. Immuta wird kommerziell lizenziert.",
    },
  ],
  related: [
    "automated-data-governance",
    "data-access-governance",
    "unity-catalog-alternative",
  ],
};

const unity: TopicCopy = {
  id: "unity-catalog-alternative",
  name: "Classifyre vs. Unity Catalog",
  metaTitle:
    "Classifyre vs. Unity Catalog: Ehrlicher Governance-Vergleich (2026)",
  metaDescription:
    "Objektiver Architekturvergleich zwischen Classifyre und Databricks Unity Catalog: Databricks-native Lakehouse-Governance vs. herstellerunabhängige souveräne Data Governance.",
  keywords: [
    "Unity Catalog Alternative",
    "Classifyre vs Unity Catalog",
    "Open Source Unity Catalog Alternative",
    "Data Governance über Databricks hinaus",
    "Lakehouse Governance Open Source",
    "Iceberg Delta Governance",
  ],
  h1: "Classifyre vs. Unity Catalog: Governance in Databricks vs. über Ihre ganze Landschaft",
  lede: "Databricks Unity Catalog ist die natürliche, tief integrierte Governance-Schicht für Teams im Databricks Lakehouse. Classifyre ist eine herstellerunabhängige Open-Source-Plattform (Apache-2.0), die alles rund um und neben Databricks steuert – On-Premises-Datenbanken, Iceberg, Delta, Parquet, Object Storage, Wikis und BI-Werkzeuge – aus einer selbst betriebenen Oberfläche.",
  demo: "query",
  demoCaption:
    "Eine Databricks-Delta-Tabelle live verknüpft mit einer On-Premises PostgreSQL-Datenbank unter einheitlichen Masken.",
  mascot: "looking-around",
  mascotAlt: "Classifyre vs. Unity Catalog Vergleich",
  pointsTitle: "Wo sich die beiden Plattformen unterscheiden",
  points: [
    {
      title: "Gesamte Datenlandschaft vs. Databricks-Fokus",
      body: "Unity Catalog glänzt innerhalb von Databricks (und Engines mit seinen Katalog-APIs). Classifyre verwaltet 40+ Quelltypen – relationale Datenbanken, ODBC, Iceberg REST, rohe Parquet-/Delta-Buckets, Databricks Delta und Kollaborationstools – mit einheitlichen Gruppenregeln und Audit-Logs.",
      href: docs.lakehouse,
      linkLabel: "Lakehouse- & Quellen-Doku",
    },
    {
      title: "Klassifizierungsbasierte Maskierung vs. SQL-UDFs pro Spalte",
      body: "In Classifyre folgen Spaltenmasken (geschwärzt, letzte vier, deterministischer Hash, leer, verborgen) automatisch der Klassifizierung oder lassen sich direkt im Dialog anpassen – ohne Pflege zahlreicher SQL-Maskierungsfunktionen.",
      href: docs.masking,
      linkLabel: "So funktioniert Maskierung",
    },
    {
      title: "100 % Open Source vs. kommerzielle Plattform + OSS-Teilmenge",
      body: "Databricks hat einen Unity-Catalog-Server unter LF AI & Data veröffentlicht, während zentrale Enterprise-Funktionen (UI, automatische Klassifizierung, Lineage, Audit-Systemtabellen) im kommerziellen Databricks laufen. Classifyre liefert die gesamte Governance-Plattform unter Apache-2.0.",
      href: docs.deployment,
      linkLabel: "Open-Source-Betrieb",
    },
    {
      title: "Komplementär einsetzbar – kein striktes Entweder-oder",
      body: "Classifyre liest Databricks-Delta-Tabellen über External Data Access und scannt Iceberg-REST-Kataloge. So lässt sich Unity Catalog für Databricks-Notebooks behalten, während Classifyre quellübergreifendes BI, Maskierung und Nicht-Databricks-Systeme abdeckt.",
      href: docs.dataQuery,
      linkLabel: "Databricks-Integration",
    },
  ],
  detail: {
    title: "Einzel-Lakehouse-Tiefe vs. herstellerunabhängige Governance",
    paragraphs: [
      "Unity Catalog ist hervorragend, wenn Ihre gesamte Daten- und KI-Plattform auf Databricks läuft. Es regelt Delta-Tabellen, Spark- und Python-Notebooks, MLflow-Modelle, Volumes und SQL Warehouses nativ ohne Zusatzlatenz – inklusive automatischer Lineage und Delta Sharing.",
      "Reibung entsteht, sobald Daten nicht ausschließlich in Databricks liegen – was auf fast jedes Unternehmen und jede öffentliche Verwaltung zutrifft. Operative PostgreSQL-, MySQL-, Oracle- und SQL-Server-Datenbanken, Iceberg-Tabellen auf S3 oder eigenem MinIO, Dateiserver, Confluence-Wikis und Power-BI-/Excel-Nutzer liegen außerhalb von Databricks Compute.",
      "Classifyre löst diese breitere Aufgabe, ohne eine Migration in eine kommerzielle Cloud zu erzwingen. Es verbindet bestehende Datenbanken, Buckets, Iceberg-Kataloge und Databricks-Delta-Tabellen direkt an der Quelle, klassifiziert sensible und fachspezifische Daten automatisch, setzt Zeilenfilter und Spaltenmasken in SQL und BI durch und ermöglicht fachliche Datenprodukt-Anfragen – selbst betrieben auf Docker, Kubernetes oder OpenShift.",
    ],
  },
  comparison: {
    title: "Classifyre vs. Unity Catalog: Technischer Vergleich",
    asOf: "Stand November 2026 nach öffentlicher Dokumentation von Databricks und LF AI & Data Unity Catalog.",
    columns: {
      aspect: "Kriterium",
      them: "Unity Catalog (Databricks)",
      us: "Classifyre",
    },
    architecture: {
      title: "Wie beide Schichten in Ihrer Architektur sitzen",
      lede: "Unity Catalog ist der native Metastore und Sicherheitskern in Databricks. Classifyre ist eine unabhängige, selbst betriebene Governance-Schicht über Datenbanken, Lakehouses und BI-Werkzeuge.",
      them: {
        name: "Unity Catalog",
        badge: "Databricks-nativer Metastore · Cloud + OSS-Server",
        flow: [
          {
            step: "01 · Metastore & Katalog",
            detail:
              "Kataloge, Schemata, Tabellen, Volumes und KI/ML-Modelle zentral in Unity Catalog registriert",
          },
          {
            step: "02 · SQL-Funktionen & ABAC",
            detail:
              "Grants, SQL-Zeilenfilter-UDFs, Spaltenmasken-Funktionen oder Tag-basierte Policies",
          },
          {
            step: "03 · Databricks Compute",
            detail:
              "Nativ durchgesetzt in Spark-Clustern, Databricks-Notebooks, SQL Warehouses und Delta Sharing",
          },
        ],
        takeaway:
          "Optimal, wenn Daten, Pipelines, Notebooks und ML-Workloads überwiegend im Databricks Lakehouse leben.",
      },
      us: {
        name: "Classifyre",
        badge: "Herstellerunabhängige Governance · Apache-2.0",
        flow: [
          {
            step: "01 · 40+ & eigene Quellen",
            detail:
              "Verbindet Postgres, MySQL, ODBC, Iceberg, Databricks Delta, Parquet-Buckets, Wikis und Fachsysteme direkt",
          },
          {
            step: "02 · Detektoren & Gruppenregeln",
            detail:
              "Automatische PII-/Secret- & eigene KI-/Regex-Klassifizierung steuert 5 Maskenarten und Zeilenfilter",
          },
          {
            step: "03 · SQL, BI & Datenprodukte",
            detail:
              "Persönliche Power-BI-, Excel-, ODBC- und SQL-Verbindungen plus Datenprodukte & Delta-Quellen",
          },
        ],
        takeaway:
          "Optimal, wenn Ihre Landschaft über Databricks hinausgeht, On-Premises-/OpenShift-/Kubernetes-Souveränität verlangt oder vollständig Open Source sein soll.",
      },
    },
    scorecard: {
      title: "Funktionsvergleich auf einen Blick",
      lede: "Eine ehrliche Einordnung, wo Unity Catalog überlegen ist und wo Classifyre besser passt.",
      items: [
        {
          dimension:
            "Native Databricks-Notebooks, Spark-ETL & ML-Modell-Governance",
          them: { level: "native", label: "Tief integriert" },
          us: { level: "none", label: "Außerhalb von Classifyre" },
        },
        {
          dimension:
            "Quellübergreifende Governance (On-Prem-DBs, ODBC, Iceberg, Dateien, SaaS)",
          them: { level: "partial", label: "Via Lakehouse Federation" },
          us: { level: "native", label: "40+ & eigene Konnektoren" },
        },
        {
          dimension:
            "Vollständiges Open Source (UI, Masking, SSO, Audit, Lineage)",
          them: { level: "partial", label: "OSS-Server ist Teilmenge" },
          us: { level: "native", label: "100 % Apache-2.0" },
        },
        {
          dimension:
            "Spaltenmaskierung ohne Code (schwärzen, letzte 4, Hash, leer, verborgen)",
          them: { level: "supported", label: "SQL-UDFs / Tag-ABAC" },
          us: { level: "native", label: "Klassifizierungsbasiert im UI" },
        },
        {
          dimension:
            "Standard- + eigene KI/ML/Regex/Python-Detektoren (Tabellen & Dokumente)",
          them: {
            level: "supported",
            label: "Databricks-Tabellenklassifizierung",
          },
          us: { level: "native", label: "PII, Secrets, lokale KI & LLM" },
        },
        {
          dimension:
            "Power-BI-, Excel- & ODBC-Zugriff ohne Cloud-Warehouse-Kosten",
          them: { level: "supported", label: "Über Databricks SQL Warehouse" },
          us: { level: "native", label: "Integriertes TLS-Postgres-Gateway" },
        },
        {
          dimension: "Verwaltete Datenprodukte",
          them: { level: "native", label: "Zugriffsanfragen & Delta Sharing" },
          us: { level: "native", label: "Anfragen & Live-/Delta-Shares" },
        },
        {
          dimension:
            "On-Premises, Air-Gapped & Kubernetes / OpenShift Eigenbetrieb",
          them: { level: "partial", label: "Vollumfang nur in der Cloud" },
          us: { level: "native", label: "Vollständig auf K8s & OpenShift" },
        },
      ],
    },
    tradeoffs: {
      title: "Stärken und ehrliche Grenzen – auf beiden Seiten",
      lede: "Klare Grenzen helfen, die richtige Kombination für Ihre Datenplattform zu wählen.",
      themPros: {
        heading: "Wo Unity Catalog stark ist",
        items: [
          "Nahtlose Governance ohne zusätzlichen Hop innerhalb von Databricks Spark-Jobs, Python-/SQL-Notebooks, SQL Warehouses und MLflow-Modellen.",
          "Petabyte-Skalierung mit integriertem Delta Sharing und automatischer Spalten-Lineage in Databricks-Pipelines.",
          "Open-Source Unity-Catalog-Server (LF AI & Data) schafft offene Katalog-APIs für verschiedene Lakehouse-Engines.",
        ],
      },
      themCons: {
        heading: "Wo Unity Catalog an Grenzen stößt",
        items: [
          "Der volle Funktionsumfang (UI, automatische Klassifizierung, Audit-Systemtabellen, umfassende Lineage) setzt die kommerzielle Databricks-Cloud voraus, nicht nur den OSS-Server.",
          "Architektonisch stark an Databricks gebunden – On-Premises-Datenbanken, Nicht-Databricks-Dateien, Wikis oder Air-Gapped-Netze verursachen Zusatzaufwand und Cloud-Kosten.",
          "Spaltenmasken und Zeilenfilter erfordern meist das Erstellen und Pflegen von SQL-UDFs oder Databricks-spezifischen ABAC-Tags.",
        ],
      },
      usPros: {
        heading: "Wo Classifyre stark ist",
        items: [
          "Herstellerunabhängig und 100 % Apache-2.0 Open Source: komplette Weboberfläche, SSO, Rollen, Maskierung, SQL-/BI-Gateway, Datenprodukte und Audit-Logs ohne Cloud-Bindung.",
          "Steuert 40+ heterogene Quellen – On-Prem PostgreSQL/MySQL/ODBC, Iceberg, Delta, Parquet, Databricks, Buckets und unstrukturierte Dokumente – aus einer Oberfläche.",
          "Integrierte PII- und Secret-Pakete plus eigene Geschäftsdetektoren (Regex, Python, lokale CPU-KI-Extraktion, private LLMs) steuern die mehrstufige Maskierung automatisch.",
          "Vollständig selbst betreibbar auf Docker, Kubernetes oder OpenShift – auch komplett offline oder im eigenen Rechenzentrum.",
        ],
      },
      usCons: {
        heading: "Ehrliche Grenzen von Classifyre",
        items: [
          "Regelt keine Databricks-Notebooks, Spark-ETL-Cluster oder MLflow-Modelle, die direkt in Databricks Compute laufen.",
          "Liest Databricks-Delta-Tabellen über Unity Catalog External Data Access (Tabellen, keine Databricks-SQL-Views).",
          "Ersetzt keine verteilte Petabyte-Spark-Engine für schwere Data-Engineering-Transformationen.",
        ],
      },
    },
    chooseWhen: {
      title: "Entscheidungshilfe: Unity Catalog oder Classifyre?",
      them: {
        heading: "Wählen Sie Unity Catalog, wenn …",
        items: [
          "Ihre Organisation Databricks als primäre Cloud-Daten- und KI-Plattform standardisiert hat.",
          "Sie native Governance für Spark-Notebooks, ML-Modelle und Petabyte-Databricks-Pipelines brauchen.",
          "Der Betrieb in der Databricks-Cloud zu Ihrem Budget und Ihren Datenschutzvorgaben passt.",
        ],
      },
      us: {
        heading: "Wählen Sie Classifyre, wenn …",
        items: [
          "Ihre Daten über On-Premises-Datenbanken, Iceberg-/Delta-/Parquet-Speicher, SaaS-Systeme und ggf. Databricks parallel verteilt sind.",
          "Sie eine 100 % Open-Source-Plattform für Kubernetes, OpenShift oder On-Premises ohne Cloud-Herstellerbindung suchen.",
          "Sie automatische Erkennung, mehrstufige Maskierung ohne SQL-UDFs, persönlichen Power-BI-/Excel-/ODBC-Zugriff und fachliche Datenprodukt-Anfragen benötigen.",
        ],
      },
    },
    rows: [
      {
        aspect: "Lizenz & Open-Source-Umfang",
        them: "Kommerzielle Databricks-Plattform; LF AI & Data OSS-Server deckt eine Katalog-Teilmenge ab",
        us: "100 % Apache-2.0 Open Source – komplette UI, SSO, Maskierung, Zeilenfilter, Gateway und Audit",
      },
      {
        aspect: "Quellen-Reichweite",
        them: "Databricks Lakehouse, Delta/Iceberg via UniForm und Lakehouse Federation",
        us: "40+ heterogene Quellen (On-Prem-DBs, ODBC, Iceberg, Delta, Parquet, Databricks, Buckets, Wikis) + eigene Plugins",
      },
      {
        aspect: "Spaltenmaskierung",
        them: "SQL-Maskierungsfunktionen pro Spalte oder Tag-basiertes ABAC",
        us: "Klassifizierungsbasiert oder per Dialog: geschwärzt, letzte vier, deterministischer Hash, leer, verborgen",
      },
      {
        aspect: "Zeilenfilter",
        them: "SQL-Zeilenfilter-Funktionen pro Tabelle oder ABAC-Policies",
        us: "Geschlossene Gruppen-Zeilenfilter – identisch wirksam in SQL, BI, Exporten und Datenprodukten",
      },
      {
        aspect: "Erkennung & Klassifizierung",
        them: "Datenklassifizierung für Databricks-Tabellen (kommerzielle Plattform)",
        us: "Standard-PII & Secrets + eigene Regex-, Python-, lokale CPU-KI-Extraktions- und private LLM-Detektoren für Tabellen und Dokumente",
      },
      {
        aspect: "Notebooks & ML-Governance",
        them: "Nativ für Spark-Notebooks, Volumes, Feature Stores und MLflow-Modelle",
        us: "Nicht in Databricks Compute; steuert SQL, BI, MCP-Agenten und geteilte Datenprodukte",
      },
      {
        aspect: "Betrieb & Souveränität",
        them: "Databricks-Cloud (AWS, Azure, GCP); minimaler OSS-Server selbst betreibbar",
        us: "Gesamte Plattform auf Docker, Kubernetes & OpenShift – On-Prem, Private Cloud oder Public Cloud; offline-fähig",
      },
    ],
    note: "Databricks und das LF-AI-&-Data-Projekt entwickeln sich laufend weiter; prüfen Sie den aktuellen Stand in der offiziellen Dokumentation. Korrekturen gerne an contact@classifyre.com.",
    sources: [
      {
        label: "Databricks: Zeilenfilter und Spaltenmasken",
        href: "https://docs.databricks.com/en/data-governance/unity-catalog/filters-and-masks/",
      },
      {
        label: "Unity Catalog Open-Source-Repository (LF AI & Data)",
        href: "https://github.com/unitycatalog/unitycatalog",
      },
      {
        label: "Classifyre: Lakehouse- & Databricks-Quellen",
        href: docs.lakehouse,
      },
      {
        label: "Classifyre: SQL, Maskierung & geteilte Datasets",
        href: docs.dataQuery,
      },
    ],
  },
  notDo: {
    title:
      "Was Classifyre nicht tut – und wie hybride Durchsetzung funktioniert",
    body: "Classifyre setzt keine Masken innerhalb von Databricks-Compute-Clustern durch und ersetzt Unity Catalog nicht für Databricks-Notebooks und Spark-Jobs. In hybriden Landschaften regelt Unity Catalog die Databricks-Engineering-Jobs, während Organisationen direkte Analysten-Logins auf PostgreSQL, Oracle, ODBC und Storage entziehen, sodass BI-, SQL- und MCP-Zugriffe ausschließlich über Classifyre laufen.",
  },
  faq: [
    {
      q: "Kann Classifyre parallel zu Unity Catalog eingesetzt werden?",
      a: "Ja – viele hybride Teams nutzen beides. Unity Catalog regelt Spark-Pipelines und Notebooks in Databricks, während Classifyre Databricks-Delta-Tabellen (über External Data Access) gemeinsam mit PostgreSQL, Iceberg, Parquet und ODBC-Systemen für Power BI, Excel, Maskierung und Audit-Logs bündelt.",
    },
    {
      q: "Kann Classifyre Unity-Catalog-Delta- und Iceberg-Tabellen lesen?",
      a: "Ja. Classifyre fragt Databricks-Unity-Catalog-Delta-Tabellen ab (bei aktiviertem External Data Access) und scannt Iceberg-REST-Kataloge einschließlich des Iceberg-REST-Endpunkts von Unity Catalog. Databricks-SQL-Views werden gelistet, sind aber mangels eigener Dateien nicht direkt abfragbar.",
    },
    {
      q: "Wie verhält sich Classifyre zum Open-Source Unity-Catalog-Server?",
      a: "Der Open-Source Unity-Catalog-Server konzentriert sich auf offene Katalog-APIs für verschiedene Engines, während Management-UI, automatische Klassifizierung und Audit-Funktionen in der kommerziellen Databricks-Plattform liegen. Classifyre liefert die vollständige Governance-Plattform unter Apache-2.0.",
    },
  ],
  related: [
    "delta-sharing-alternative",
    "data-access-governance",
    "immuta-alternative",
  ],
};

const salesforce: TopicCopy = {
  id: "salesforce-data-governance",
  name: "Salesforce-Daten maskieren",
  metaTitle: "Salesforce-Daten in SQL und BI maskiert nutzen",
  metaDescription:
    "Salesforce live mit SQL und BI abfragen: personenbezogene Daten maskieren, Zeilen je Team begrenzen, gelesene Tabellen protokollieren. Open Source.",
  keywords: [
    "Salesforce Daten maskieren",
    "Salesforce Datenmaskierung",
    "Salesforce Data Governance",
    "Salesforce SQL Abfrage",
    "Salesforce Power BI Zugriff",
    "Salesforce personenbezogene Daten",
    "Salesforce Objektbeziehungen",
    "Salesforce Datenmodell anzeigen",
  ],
  h1: "Salesforce-Daten in SQL und BI nutzen, personenbezogene Daten maskiert",
  lede: "Für viele Auswertungen braucht es Salesforce zusammen mit Produkt- und Rechnungsdaten. Ein Export erzeugt eine weitere Kopie aller Namen, Telefonnummern und Supportfälle, für die die Berechtigungen aus Salesforce nicht mehr gelten. Classifyre liest Salesforce-Objekte live, verknüpft sie mit Ihren Datenbanken und Ihrem Lakehouse und wendet Ihre Masken und Zeilenregeln auf jede Abfrage an, die es ausführt.",
  demo: "crm",
  demoCaption:
    "Zwei Personen führen dasselbe SQL aus. Die Analystin sieht alle Regionen, E-Mail und Telefon sind maskiert. Der Account Executive sieht nur West, dafür im Klartext.",
  mascot: "looking-at-you",
  mascotAlt: "Das Classifyre-Maskottchen schaut Sie direkt an",
  pointsTitle: "Eine geregelte Abfrage statt exportierter Tabellen",
  points: [
    {
      title: "Eine Frage über drei Systeme",
      body: "Welche Vertragsverlängerungen sind gefährdet? In unserem Demo-Workspace Quillmere Payroll verknüpft eine einzige Abfrage Verkaufschancen und Fälle live aus Salesforce mit Nutzungsdaten aus PostgreSQL und Rechnungen aus Iceberg. Sie findet Verlängerungen, die in den nächsten 90 Tagen anstehen und bei denen die Nutzung gesunken, eine Rechnung überfällig und mindestens drei Fälle offen sind.",
      href: docs.dataQuery,
      linkLabel: "So funktionieren Abfragen",
    },
    {
      title: "Schützen, was nur Ihr Unternehmen kennt",
      body: "Integrierte Detektoren suchen nach gängigen personenbezogenen Daten und Geheimnissen, etwa E-Mail-Adressen oder eingefügten Schlüsseln. Für alles andere ergänzen Sie eigene. Im Demo-Workspace findet ein Muster die Codes, mit denen Kunden das Bankkonto für ihre Lohnzahlungen ändern. Stellen Sie diesen Detektor auf „Sensibel“, werden die Spalten mit solchen Funden ohne neuen Scan maskiert. Auch KI-Detektoren und Tags können eine Stufe erhalten – für die ganze Tabelle oder nur für die Spalten, die Sie auswählen. Die integrierten Detektoren für personenbezogene Daten und Geheimnisse stufen Spalten automatisch ein.",
      href: docs.columnSensitivity,
      linkLabel: "Sensibilität von Spalten",
    },
    {
      title: "Sehen, wie Ihre Salesforce-Objekte zusammenhängen",
      body: "Das Visuelle Schema zeigt Ihre Salesforce-Objekte und die Nachschlagefelder, die sie verbinden. Im Demo-Workspace sind es fünf Objekte und acht Verknüpfungen. Drei davon verbinden einen konvertierten Lead mit Account, Kontakt und Opportunity. Wählen Sie Spalten aus, und das passende SQL entsteht automatisch. Maskierte Spalten sind markiert. Verborgene werden gezählt, aber nie genannt.",
      href: docs.visualSchema,
      linkLabel: "Visuelles Schema",
    },
    {
      title: "Datenprodukt aus einer gesperrten Tabelle vorschlagen",
      body: "Im Demo-Workspace kann ein Vertriebler der Region West die Supportfälle nicht öffnen, sieht aber, welche Spalten es gibt. Er wählt die benötigten Spalten aus, verknüpft sie mit Accounts und schlägt ein Datenprodukt vor. Ein Datenteam übernimmt und veröffentlicht es mit 51 Fällen aus der Region West. Gewünscht war auch der Falltext. Darin hatte Classifyre aber AWS-Schlüssel gefunden, deshalb bleibt diese Spalte verborgen.",
      href: docs.dataProducts,
      linkLabel: "Datenprodukte",
    },
    {
      title: "Auch Kopien innerhalb von Salesforce finden",
      body: "Ein Fall kann auch E-Mail und Telefonnummern des Kontakts enthalten, und in der Beschreibung landet oft alles Mögliche. Classifyre kennzeichnet jede Spalte, in der es sensible Daten findet, und zeigt, wie sie maskiert ist. Ein Steward prüft die Kennzeichnungen, korrigiert Fehler und ergänzt, was die Erkennung übersehen hat.",
      href: docs.masking,
      linkLabel: "Maskierte und verborgene Spalten",
    },
    {
      title: "Dieselben Regeln in jedem Werkzeug",
      body: "Dieselben Zugriffsregeln gelten im SQL-Editor, in Power BI oder Excel über eine persönliche SQL-Verbindung und wenn ein KI-Agent das Token dieser Person nutzt. Jede mit SQL gelesene Tabelle wird protokolliert: wer sie gelesen hat und ob über die App, eine Verbindung oder einen Agenten.",
      href: docs.sqlConnections,
      linkLabel: "SQL- und BI-Verbindungen",
    },
  ],
  detail: {
    title: "Wer sieht was",
    paragraphs: [
      "Die Analystin aus Revenue Operations sieht alle Regionen. Namen von Kontakten erscheinen als ****, E-Mail-Adressen als Hash, der sich weiterhin mit den Rechnungsdaten verknüpfen lässt, und von Telefonnummern sind nur die letzten vier Ziffern sichtbar. Falltexte sind geschwärzt. Rabattgrenzen und Codes für Kontoänderungen fehlen ganz.",
      "Der Account Executive muss seine Kunden anrufen können. Deshalb sieht er Kontakte und Verkaufschancen im Klartext, aber nur für die Region West. Die Codes für Kontoänderungen sind „Eingeschränkt“ und bleiben selbst für Personen verborgen, die die Tabelle im Klartext lesen. Auf die Tabellen mit Fällen, Rechnungen und Nutzungsdaten hat er keinen Zugriff. Über einen freigegebenen Datensatz, den er angefragt hat, sieht er Nummer, Status und Priorität der Fälle aus der Region West, aber nicht den Falltext. Owner und Stewards sehen in allen Zeilen die Originalwerte.",
      "Jede Spalte hat eine Maske für alle, die sie nicht im Klartext lesen dürfen. Je nach Person unterscheidet sich, welche Tabellen und Zeilen sie erhält und ob sie diese im Klartext liest. Zeilenregeln gelten auch für Admins: Ohne Regel für eine ihrer Gruppen sehen sie keine Zeilen.",
      "Verbinden Sie Classifyre über einen Salesforce-Benutzer, der nur lesen darf. Salesforce wendet dessen Objekt- und Feldrechte und in der Regel auch die Freigaberegeln an. Mehr als dieser Benutzer kann über Classifyre niemand lesen. Wenn es sicher ist, gibt Classifyre Filter an Salesforce weiter, damit weniger Datensätze zurückkommen. Filter auf Spalten, die für die abfragende Person maskiert sind, werden nie weitergegeben.",
    ],
    href: docs.salesforce,
    linkLabel: "Salesforce-Benutzer nur zum Lesen einrichten",
  },
  notDo: {
    title: "Diese Grenzen sollten Sie einplanen",
    body: "Die Regeln gelten für Zugriffe über Classifyre. Sie ändern nicht, was Personen in Salesforce sehen. Entziehen Sie deshalb auch nicht mehr benötigte direkte Zugriffe über API, Berichte oder Exporte. Scans und Abfragen verbrauchen das Salesforce-API-Kontingent Ihrer Organisation. Bei großen Berichten liefert Salesforce nur einen Teil der Zeilen. Wenn Sie alle brauchen, fragen Sie die Objekte ab. Die Erkennung findet nicht alles: Im Demo-Workspace musste ein Steward Nachnamen, Kontonummern und Bankleitzahlen selbst kennzeichnen. Die Maske, die Kennungen aus Texten entfernt, kennt Ihre eigenen Codes nicht. Schwärzen oder verbergen Sie in diesem Fall die ganze Spalte. Hashing ist Pseudonymisierung, keine Anonymisierung. Classifyre ist nicht mit Salesforce verbunden und wird nicht von Salesforce empfohlen.",
  },
  faq: [
    {
      q: "Müssen wir Salesforce-Daten zuerst in ein Warehouse kopieren?",
      a: "Nein. Abfragen lesen Salesforce-Objekte erst bei der Ausführung. Einige Daten speichert Classifyre aber: Funde aus Scans, die auch die gefundenen Werte enthalten können, und Abfrageergebnisse, die nach 24 Stunden ablaufen. Wer exportieren darf, kann außerdem Kopien speichern. Auch dafür gelten dieselben Masken und Zeilenregeln.",
    },
    {
      q: "Welche Rechte braucht Classifyre in Salesforce?",
      a: "Classifyre braucht einen Benutzer mit API-Zugriff, der nur die von Ihnen gewählten Objekte und Felder lesen darf. Für Berichte muss er diese auch ausführen dürfen. Verwenden Sie weder einen Administrator noch das Profil „Standard User“, denn beide können Datensätze ändern. Alle nötigen Rechte stehen in der Anleitung.",
    },
    {
      q: "Gelten die Berechtigungen aus Salesforce weiterhin?",
      a: "Ja, aber nur für den einen Benutzer, mit dem sich Classifyre anmeldet. Salesforce prüft dessen Objekt- und Feldrechte und in der Regel auch die Freigaberegeln. Mit „View All Records“ oder „View All Data“ kann er auch Datensätze außerhalb dieser Freigaberegeln lesen. Da alle Abfragen über diesen Benutzer laufen, entscheiden die Regeln in Classifyre, was jede Person sieht.",
    },
    {
      q: "Kann ich sehen, wie Salesforce-Objekte zusammenhängen?",
      a: "Ja. Das Visuelle Schema zeigt die gescannten Objekte und die Nachschlagefelder, die sie verbinden. Sie können Tabellen aus anderen Quellen daneben platzieren, eigene Verknüpfungen zeichnen und das erzeugte SQL öffnen. Das Diagramm lässt sich auch als Bild, SVG, JSON oder DBML exportieren. Die Verknüpfungen stammen aus dem letzten Scan. Scannen Sie daher erneut, wenn sich Nachschlagefelder geändert haben.",
    },
    {
      q: "Welche Detektoren können eine Spalte als sensibel einstufen?",
      a: "Die integrierten Detektoren für personenbezogene Daten und Geheimnisse tun das automatisch. Außerdem können Sie für Regex-, GLiNER-, Code-, KI-, Entscheidungs- und Textklassifizierungs-Detektoren sowie für Tags eine Stufe festlegen. Nennt ein Fund seine Spalte, etwa ein Regex-Treffer, gilt die Stufe für diese Spalte. Bezieht er sich auf die ganze Tabelle, etwa eine KI-Antwort oder ein Tag, gilt sie für alle Spalten oder nur für die, die Sie angeben. Die strengste Stufe gilt, die Einstellung eines Stewards hat aber Vorrang.",
    },
    {
      q: "Wie kommt man an Daten aus einer Tabelle, die man nicht öffnen darf?",
      a: "Man kann Zugriff auf die Tabelle anfragen oder einen freigegebenen Datensatz, der nur die benötigten Spalten enthält. Ein Datenteam prüft die Anfrage und veröffentlicht den Datensatz. Die Owner der gelesenen Tabellen werden darüber informiert. Gelesen wird mit den Rechten dieses Teams, die bei jedem Zugriff neu geprüft werden. Eine Spalte kann strenger geschützt sein als in der ursprünglichen Tabelle, aber nie mehr zeigen. Wer den Datensatz liest, erhält keinen Zugriff auf die Tabellen selbst.",
    },
    {
      q: "Können KI-Agenten Salesforce über Classifyre abfragen?",
      a: "Ja, über MCP mit dem Token einer angemeldeten Person. Der Agent erhält die Tabellen, Zeilen und Masken dieser Person, und seine Lesezugriffe werden protokolliert. Eine eigene Identität hat er nicht. Nutzt er ein externes KI-Modell, können die Ergebnisse an dessen Anbieter gehen.",
    },
  ],
  related: ["crm-data-governance", "data-access-governance"],
};

const crm: TopicCopy = {
  id: "crm-data-governance",
  name: "CRM-Datenzugriff steuern",
  metaTitle: "CRM-Datenzugriff steuern: CRMs und Datenbanken",
  metaDescription:
    "Dieselben Arten von Regeln für Salesforce, HubSpot, Dynamics 365, Attio und Datenbanken: Freigaben, Masken und Zeilenregeln. Open Source, selbst betrieben.",
  keywords: [
    "CRM Datenzugriff steuern",
    "CRM Data Governance",
    "CRM Datenmaskierung",
    "mehrere CRM-Systeme abfragen",
    "HubSpot Data Governance",
    "Dynamics 365 Data Governance",
  ],
  h1: "Einheitliche Zugriffsregeln für Ihre CRMs und Datenbanken",
  lede: "Nach einer Fusion, einer regionalen Einführung oder einem Systemwechsel kann derselbe Kunde in mehreren CRMs und Datenbanken stehen. Um die Daten zu vergleichen, exportieren Teams jedes System in eine Tabelle. Mit Classifyre fragen Sie sie gemeinsam ab und steuern den Zugriff zentral, mit denselben Arten von Freigaben, Masken und Zeilenregeln.",
  demo: "query",
  demoCaption:
    "Eine Abfrage verknüpft Kunden mit ihren Bestellungen in einem anderen System. Die E-Mail-Adressen bleiben gehasht.",
  mascot: "looking-around",
  mascotAlt: "Das Classifyre-Maskottchen schaut sich um",
  pointsTitle: "Was Classifyre in jedem CRM liest",
  points: [
    {
      title: "Salesforce: Objekte, Berichte und Dashboards",
      body: "Fragen Sie Standard- und eigene Objekte sowie gespeicherte Berichte live ab. Scans erfassen auch Dashboards und zeigen, welche Objekte in Berichte und welche Berichte in Dashboards einfließen. Classifyre verbindet sich über eine App, die als ein bestimmter Salesforce-Benutzer läuft. Dieser sollte nur lesen dürfen.",
      href: docs.salesforce,
      linkLabel: "Salesforce verbinden",
    },
    {
      title: "HubSpot: Objekte und Listen",
      body: "Fragen Sie Kontakte, Unternehmen, Deals, Tickets, eigene Objekte und daraus erstellte Listen ab. Die Verbindung läuft über ein Token einer privaten App, das nur lesen darf, oder über OAuth. Für in der EU gehostete Konten können Sie die EU-Adresse von HubSpot einstellen.",
      href: docs.hubspot,
      linkLabel: "HubSpot verbinden",
    },
    {
      title: "Dynamics 365: Tabellen und gespeicherte Ansichten",
      body: "Fragen Sie Standard- und eigene Tabellen in Dataverse ab, dazu öffentliche gespeicherte Ansichten mit ihren jeweiligen Filtern. Wir empfehlen, die Verbindung über einen in Entra ID registrierten Anwendungsbenutzer einzurichten, der nur lesen darf.",
      href: docs.dynamics365,
      linkLabel: "Dynamics 365 verbinden",
    },
    {
      title: "Attio: Objekte und Workflow-Listen",
      body: "Fragen Sie Standard- und eigene Objekte sowie die darauf aufbauenden Workflow-Listen ab, auch Felder mit mehreren Werten. Classifyre verbindet sich über ein API-Token, das nur lesen darf.",
      href: docs.attio,
      linkLabel: "Attio verbinden",
    },
  ],
  detail: {
    title: "Verschiedene CRMs, einheitliche Entscheidungen",
    paragraphs: [
      "Jedes CRM hat eigene Feldnamen, Berechtigungen und Zugangsdaten. Verwalten Sie alle getrennt, treffen Sie dieselben Entscheidungen in jedem System neu: Ist das eine E-Mail-Adresse, wer braucht sie und für welche Region? In Classifyre halten Sie das überall auf dieselbe Weise fest: Spalte kennzeichnen, Maske wählen und einer Gruppe aus Ihrem Firmenverzeichnis Zugriff geben.",
      "Maskieren Sie E-Mail-Adressen als Hash, erhält dieselbe Adresse im gesamten Workspace denselben Hash, auch bei anderer Groß- und Kleinschreibung. So lassen sich ein Kontakt aus einem CRM und ein Kunde aus einem anderen abgleichen oder Personen nur einmal zählen, ohne dass jemand eine Adresse sieht. Abgeglichen werden Adressen, nicht Personen: Wer zwei Adressen nutzt, wird doppelt gezählt.",
      "Die Regeln legen Sie trotzdem für jede Tabelle fest, weil die Feldnamen unterschiedlich sind. Eine Zeilenregel kann in einem CRM die Region und in einem anderen die Marke verwenden. Integrierte Detektoren schlagen Kennzeichnungen vor, und für interne Codes können Sie eigene Detektoren ergänzen. Ein Steward prüft die Kennzeichnungen und ergänzt, was die Detektoren übersehen haben.",
      "Jedes CRM hat eigene API-Grenzen und unterstützt andere Filter. Wenn es sicher ist, gibt Classifyre einen Filter an das CRM weiter, aber nie für eine Spalte, die für die abfragende Person maskiert ist. Sonst liest es die Datensätze und filtert selbst, muss dafür aber mehr Daten lesen. Eine Abfrage kann bis zu acht Quellen nutzen, also auch eine Datenbank oder ein Lakehouse.",
    ],
  },
  notDo: {
    title: "Was es nicht ersetzt",
    body: "Classifyre liest Daten aus Ihren CRMs. Es führt keine Datensätze zusammen, bereinigt oder ändert sie nicht und ersetzt weder Ihr CRM noch eine Migration. Die Regeln gelten für Zugriffe über Classifyre und ändern nicht, was Personen im jeweiligen CRM sehen. Entziehen Sie deshalb auch nicht mehr benötigte direkte Zugänge und Exportrechte. Scans und Abfragen verbrauchen das API-Kontingent des jeweiligen CRM, und für jede Verbindung gelten eigene Grenzen, die in der jeweiligen Anleitung stehen. Die Erkennung findet nicht alles, Owner und Stewards sehen Originalwerte, und Hashing ist Pseudonymisierung, keine Anonymisierung. Classifyre ist mit keinem dieser Anbieter verbunden und wird von keinem empfohlen.",
  },
  faq: [
    {
      q: "Kann eine Abfrage zwei CRMs verknüpfen?",
      a: "Ja. Wenn Sie beide Tabellen lesen dürfen, können Sie sie in einer SQL-Abfrage verknüpfen. Auch Datenbanken und Lakehouse-Tabellen lassen sich ergänzen, insgesamt bis zu acht Quellen. Ihre Masken und Zeilenregeln gelten für jede Tabelle schon vor der Verknüpfung.",
    },
    {
      q: "Müssen wir zuerst auf ein einziges CRM umsteigen?",
      a: "Nein. Sie können Ihre CRMs dort abfragen, wo sie sind, und in Ruhe entscheiden, ob Sie sie zusammenführen. Classifyre kann zeigen, welche Kunden sie gemeinsam haben, überträgt die Daten aber nicht.",
    },
    {
      q: "Können verschiedene Personen unterschiedliche Masken sehen?",
      a: "Jede Spalte hat eine Maske für alle, die sie nicht im Klartext lesen dürfen. Einzelnen Gruppen können Sie den Klartext erlauben, und Zeilenregeln können je Gruppe unterschiedlich sein. Außerdem können Sie eine Spalte so einschränken, dass nur Owner und Stewards sie sehen.",
    },
    {
      q: "Welche Rechte sollte der Zugang zu jedem CRM haben?",
      a: "Richten Sie für Classifyre einen eigenen Zugang ein, der nur die gewünschten Daten lesen darf. Mehr als dieser Zugang kann über Classifyre niemand lesen. Was jeweils nötig ist, steht in der Anleitung zum CRM.",
    },
  ],
  related: ["salesforce-data-governance", "data-access-governance"],
};

const datahubOpenmetadata: TopicCopy = {
  id: "datahub-openmetadata-comparison",
  name: "DataHub vs. OpenMetadata vs. Classifyre",
  metaTitle:
    "DataHub vs. OpenMetadata vs. Classifyre: Open-Source-Vergleich (Dez 2026)",
  metaDescription:
    "DataHub vs. OpenMetadata vs. Classifyre im Vergleich auf denselben Daten (Live-Test, Dez. 2026) und im Quellcode: Abfragen pro Tabelle, Beispielwerte, PII und Secrets, Lineage, Profiling-Kosten und live maskiertes SQL/BI/MCP.",
  keywords: [
    "DataHub vs OpenMetadata",
    "Open Source Datenkatalog Vergleich",
    "DataHub Alternative",
    "OpenMetadata Alternative",
    "OpenMetadata Collate Community License",
    "DataHub Great Expectations entfernt",
    "Open Source Data Governance Plattform",
    "gesteuerter SQL Datenzugriff",
    "DataHub vs OpenMetadata vs Classifyre",
    "Profiling Kosten Snowflake",
  ],
  h1: "DataHub vs. OpenMetadata vs. Classifyre: drei Open-Source-Architekturen im Vergleich",
  lede: "Wer Ende 2026 DataHub gegen OpenMetadata bewertet, entscheidet eigentlich zwischen drei Architekturen: DataHub ist ein Stream-First-Metadatengraph (Apache-2.0); OpenMetadata kombiniert Katalog und Open-Source-Datenqualität (mit Collate Community License 1.0 für Ingestion); Classifyre ist eine 100-%-Apache-2.0-Plattform, die über Metadaten hinaus Erkennung, SQL- und CRM-Spalten-Lineage sowie live maskiertes SQL, BI und MCP vereint.",
  demo: "query",
  demoCaption:
    "Gesteuertes Live-SQL über Quellen am Ursprungsort mit Spaltenmaskierung vor WHERE, JOIN und GROUP BY — genau dort, wo reine Metadatenkataloge enden.",
  mascot: "looking-around",
  mascotAlt: "Architekturvergleich DataHub, OpenMetadata und Classifyre",
  pointsTitle: "Wo sich die drei Architekturen unterscheiden",
  points: [
    {
      title: "Statische Katalog-Stichproben vs. gesteuerter Live-Datenzugriff",
      body: "DataHub kopiert standardmäßig 20 Nicht-Null-Werte pro Spalte nach Elasticsearch (ohne Lesemaskierung), OpenMetadata speichert bis zu 50 Zeilen per Auto-Classification als JSON (mit UI-Maskierung via PIIMasker). Beide steuern kein nachgelagertes SQL oder BI. Classifyre liest Tabellen am Ursprungsort über flüchtige DuckDB-Worker und setzt Spaltenmasken und Zeilenfilter in SQL, BI über PostgreSQL TLS und MCP durch.",
      href: docs.dataQuery,
      linkLabel: "Doku zu gesteuertem SQL & Maskierung",
    },
    {
      title: "100 % Apache-2.0 durchgehend vs. gemischte Lizenzmodelle",
      body: "DataHub steht im OSS-Code durchgehend unter Apache-2.0 (Observe/Assertions in DataHub Cloud). Bei OpenMetadata stehen Server und UI unter Apache-2.0, openmetadata-ingestion jedoch unter Collate Community License 1.0 (kein konkurrierendes SaaS), und ~30 Konnektor-Schemas sind Collate-exklusiv. Classifyre ist zu 100 % Apache-2.0 ohne Bezahlversion und ohne SaaS.",
      href: docs.deployment,
      linkLabel: "Apache-2.0 Docker- & Helm-Installation",
    },
    {
      title:
        "Betriebsaufwand: ein Container oder Helm-Chart vs. Multi-Service-Stacks",
      body: "DataHub benötigt Kafka, Elasticsearch/OpenSearch und ein RDBMS. OpenMetadata ersetzt Kafka durch RDBMS, Elasticsearch/OpenSearch und Airflow bzw. OMJob. Classifyre startet mit einem Docker-Image (ab 4 GB RAM) und skaliert auf Kubernetes 1.28+ oder OpenShift 4.15+ mit PostgreSQL und flüchtigen Scan- und Query-Jobs.",
      href: docs.kubernetes,
      linkLabel: "Kubernetes- & OpenShift-Leitfaden",
    },
    {
      title:
        "Laufzeit-Python-Konnektoren, Augmentation und CRM-Spalten-Lineage",
      body: "Statt Plugins zu paketieren und Ingestion-Images neu zu bauen, bietet Classifyre versionierte Python-Notebooks direkt in der App (inkl. tables() + scan() für Live-SQL über interne APIs), rein additive Source Augmentation sowie Spalten-Lineage über SQL-Views und CRMs (Salesforce, HubSpot, Dynamics 365, Attio).",
      href: "/de/blog/articles/datahub-openmetadata-source-code-audit/",
      linkLabel: "Zum Code-Audit (Dezember 2026)",
    },
  ],
  detail: {
    title: "Die richtige Schicht für Ihr eigentliches Problem wählen",
    paragraphs: [
      "Viele Vergleiche zwischen DataHub und OpenMetadata wiederholen veraltete Aussagen aus 2023. Die statische Prüfung von DataHub master@a627803 (4. Dezember 2026) und OpenMetadata main@156ea637 (5. Dezember 2026) zeigt: DataHub hat Great Expectations in v1.8.0 entfernt (ersetzt durch einen eigenen SQLAlchemy-Profiler mit Greenlet-Query-Combiner) und den integrierten PII-Klassifikator gestrichen, während OpenMetadatas Ingestion unter Collate Community License 1.0 steht und Tabellen sequenziell ohne Query-Combiner profiliert (~1 + 3x Spalten Abfragen pro Tabelle).",
      "Beide bleiben starke Open-Source-Metadatenplattformen mit über 100 Konnektoren. DataHub führt bei Konnektor-Breite (125 Plugins inkl. Iceberg und Delta), Kafka-Streams und günstigem Cloud-Warehouse-Profiling. OpenMetadata führt bei Open-Source-Datenqualitätstests, Presidio-PII-Tagging und Katalog-UI-Maskierung.",
      "Classifyre löst die angrenzende Aufgabe, die mittelständische und regulierte Teams direkt nach dem Katalog-Aufbau trifft: Erkannte Sensitivitäten unmittelbar in live maskiertes SQL und Zeilenfilter für PostgreSQL, MySQL, SQL Server, S3/Azure/GCS Delta- und Iceberg-Tabellen, CRMs, BI-Tools und MCP-Agenten umzusetzen — ohne Kafka, Elasticsearch oder Airflow.",
    ],
    href: "/de/blog/articles/datahub-openmetadata-source-code-audit/",
    linkLabel: "Vollständiges Code-Audit (Dezember 2026)",
  },
  comparison: {
    title: "Metadatenkataloge (DataHub / OpenMetadata) vs. Classifyre",
    asOf: "Basierend auf statischer Code-Prüfung von DataHub master@a627803 (04.12.2026), OpenMetadata main@156ea637 (05.12.2026) und Classifyre v0.9.20 sowie einem Live-Lauf aller drei Tools auf denselben Daten am 06.12.2026.",
    columns: {
      aspect: "Kriterium",
      them: "DataHub & OpenMetadata",
      us: "Classifyre (v0.9.20)",
    },
    liveTest: {
      mark: "Live-Test · 06.12.2026",
      title: "Wir haben alle drei auf denselben Daten laufen lassen",
      lede: "Dieselbe Postgres-Datenbank, dieselbe Salesforce-Org, derselbe Databricks-Workspace und derselbe Storage-Bucket. Standardeinstellungen, ein Login mit Leserechten pro Tool, und Postgres hat jede Abfrage protokolliert. DataHub v1.9.1 Quickstart, OpenMetadata 2.1.1, Classifyre 0.9.18 mit Fixes. Je ein Lauf auf einem Laptop: eine grobe Orientierung, kein Benchmark.",
      columns: [
        "Was wir geprüft haben",
        "DataHub",
        "OpenMetadata",
        "Classifyre",
      ],
      rows: [
        {
          aspect: "Abfragen auf die Shop-Datenbank (erster Lauf)",
          cells: ["234", "8.327", "83"],
        },
        {
          aspect: "Abfragen auf eine Kundentabelle mit 13 Spalten",
          cells: ["14", "39", "1"],
        },
        {
          aspect: "Abfragen pro zusätzlicher Spalte",
          cells: ["+1", "+3", "+0: ein Lesevorgang pro Tabelle"],
        },
        {
          aspect: "Gespeicherte Werte",
          cells: [
            "20 Klartextwerte pro Spalte, für alle, die die Tabelle öffnen",
            "Standardmäßig keine Beispielzeilen",
            "Was es gefunden hat, sichtbar je nach Rolle",
          ],
        },
        {
          aspect: "AWS-Schlüssel in Support-Ticket 418",
          cells: [
            "Nicht gefunden (keine Tags)",
            "Ganze Ticket-Spalte als PII.Sensitive markiert",
            "Gefunden: AWS Access Key, kritisch",
          ],
        },
        {
          aspect: "Wie lifetime_value entsteht",
          cells: ["Spaltenkanten", "Spaltenkanten", "CASE → SUM → ROUND"],
        },
        {
          aspect: "Delta und Iceberg in einem Bucket",
          cells: [
            "Delta über eine eigene Quelle",
            "27 Log- und Datendateien gelistet",
            "3 abfragbare Tabellen",
          ],
        },
        {
          aspect: "Liefert die Daten selbst aus",
          cells: [
            "Nein",
            "Nein",
            "Ja: LIKE 'anna%' auf maskierter E-Mail liefert 0 (echt: 19)",
          ],
        },
        {
          aspect: "Arbeitsspeicher im Leerlauf, ein Rechner",
          cells: [
            "~4,7 GB, 6 Container",
            "~5,7 GB, 4 Container",
            "~1,95 GB, 1 Container",
          ],
        },
      ],
      figures: [
        {
          src: "/blog/assets/images/datahub-openmetadata-live-scorecard.webp",
          alt: "Ergebnistabelle aus dem Live-Test: Abfragen auf crm.customers 14, 39 und 1; pro zusätzlicher Spalte +1, +3 und +0; gespeicherte Werte; der AWS-Schlüssel in Ticket 418; wie ein Wert entsteht; Delta und Iceberg im Bucket; und ob das Tool die Daten ausliefert.",
          caption:
            "Die Ergebnistabelle aus dem Video. Jede Zelle ist ein Ergebnis des Live-Laufs.",
        },
        {
          src: "/blog/assets/images/datahub-openmetadata-live-profiling-price.webp",
          alt: "Der OpenMetadata-Profiler schickte drei Abfragen für jede der 13 Spalten von crm.customers, insgesamt 39. Auf Snowflake, BigQuery oder Databricks kostet jede Abfrage Rechenleistung.",
          caption:
            "Profiling hat seinen Preis: 3 Abfragen pro Spalte bei einer Tabelle, und im Cloud-Warehouse wird jede Abfrage abgerechnet.",
        },
        {
          src: "/blog/assets/images/datahub-openmetadata-live-classifyre-checks.webp",
          alt: "Classifyre: Detektoren arbeiten auf einem Lesevorgang (Regex, GLiNER2 auf Ihrer CPU, KI-Detektor, Decision, Text- und Bildmodelle, Python-Prüfungen); Qualitätsregeln werden zu einer Abfrage pro Tabelle; Source Augmentation ergänzt jede Quelle um einen eigenen Python-Schritt.",
          caption:
            "Die Prüfungen in Classifyre: Detektoren auf einem Lesevorgang, Qualitätsregeln als eine Abfrage pro Tabelle, Augmentation dort, wo Sie mehr brauchen.",
        },
        {
          src: "/blog/assets/images/datahub-openmetadata-live-datahub-sample-values.webp",
          alt: "DataHubs Sample-Values-Ansicht für die Spalte email von crm.customers, gespeicherte Werte unscharf gemacht.",
          caption:
            "DataHub speichert standardmäßig 20 Klartextwerte pro Spalte (hier unscharf).",
        },
        {
          src: "/blog/assets/images/datahub-openmetadata-live-openmetadata-suggested-tags.webp",
          alt: "OpenMetadatas Spaltenliste für crm.customers mit vorgeschlagenen PII.Sensitive-Tags auf email, first_name, last_name und iban.",
          caption:
            "Die Auto-Klassifizierung von OpenMetadata schlägt PII-Tags pro Spalte vor.",
        },
        {
          src: "/blog/assets/images/datahub-openmetadata-live-classifyre-aws-key-finding.webp",
          alt: "Classifyre-Befunddetails: AWS Access Key in fernhollow.support.tickets, kritisch, 95 % Konfidenz.",
          caption:
            "Classifyre benennt den AWS-Schlüssel in Ticket 418 als kritischen Befund.",
        },
        {
          src: "/blog/assets/images/datahub-openmetadata-live-classifyre-masked-query.webp",
          alt: "Classifyre Query data: Die Abfrage einer Marketing-Nutzerin auf vip_mailing_list liefert full_name und email maskiert als ****.",
          caption:
            "Der Lesezugriff selbst: maskierte Spalten, und ein Filter darauf verrät keine Werte.",
        },
        {
          src: "/blog/assets/images/datahub-openmetadata-live-classifyre-column-lineage.webp",
          alt: "Classifyre-Spalten-Lineage: lifetime_value über CASE, SUM und ROUND bis zu den Quellspalten verfolgt.",
          caption:
            "Spalten-Lineage mit der Rechenkette, nicht nur einer Kante.",
        },
        {
          src: "/blog/assets/images/datahub-openmetadata-live-openmetadata-bucket-files.webp",
          alt: "OpenMetadata listet Delta-Log-JSON-Dateien und Parquet-Datendateien aus dem Bucket als einzelne Tabellen.",
          caption:
            "OpenMetadata im Bucket: 40 Einträge, davon 27 Log- und Datendateien der Lakehouse-Tabellen.",
        },
        {
          src: "/blog/assets/images/datahub-openmetadata-live-classifyre-delta-table.webp",
          alt: "Classifyre fragt die Delta-Tabelle im Bucket ab und liefert 4 Zeilen: Die in einem späteren Delta-Commit gelöschte Zeile fehlt.",
          caption:
            "Classifyre liest die Delta-Tabelle als Tabelle und beachtet ein späteres Löschen.",
        },
        {
          src: "/blog/assets/images/datahub-openmetadata-live-classifyre-kubernetes-parts.webp",
          alt: "Classifyre auf Kubernetes mit dem Helm-Chart: API, Worker, Web, Query-Worker, SQL-Gateway, Keycloak und PostgreSQL mit ihrem Arbeitsspeicher, zusammen etwa 3,1 GiB; Scan-Jobs brauchen im Leerlauf nichts.",
          caption:
            "Classifyre auf Kubernetes (Live-Showcase, Chart 0.9.20, mit Daten): ~3,1 GiB über 7 Teile; Scans laufen als Jobs.",
        },
      ],
      note: "Fernhollow Outfitters ist ein Referenz-Setup, angelehnt an Fälle aus unserer Praxis. Abfragezahlen stammen aus dem Postgres-Statement-Log pro Login, Speicherwerte aus docker stats und kubectl top.",
      href: "/de/blog/articles/datahub-openmetadata-source-code-audit/",
      linkLabel: "Zum ausführlichen Beitrag mit Quellcode-Analyse",
    },
    architecture: {
      title: "Metadatengraph vs. gesteuerter Live-Datenzugriff",
      lede: "DataHub und OpenMetadata indexieren Metadaten, profilieren Spalten und kopieren statische Beispielzeilen in Such- oder JSON-Speicher. Classifyre liest pro Scan einmal eine begrenzte Stichprobe und verbindet sie mit gesteuerten Live-Query-Workern.",
      them: {
        name: "DataHub / OpenMetadata",
        badge: "Metadatenkataloge · Kafka/ES/Airflow-Stacks",
        flow: [
          {
            step: "01 · Metadaten- & Profiling-Pipelines",
            detail:
              "125 OSS-Plugins (DataHub) bzw. 106 OSS + ~30 Collate-Schemas (OpenMetadata) indexieren Schemas und Statistiken",
          },
          {
            step: "02 · Statische Stichproben-Kopien",
            detail:
              "20 Werte/Spalte in ES (DataHub-Standard) bzw. bis zu 50 Zeilen als DB-JSON (OpenMetadata Auto-Classification)",
          },
          {
            step: "03 · Katalog-Suche & Datenqualität",
            detail:
              "Glossar, Lineage und OSS-DQ-Tests (OpenMetadata); nachgelagerte SQL-/BI-Abfragen bleiben außerhalb",
          },
        ],
        takeaway:
          "Ideal, wenn Ihr Hauptziel ein breiter Metadatengraph über 100+ Systeme oder Open-Source-Datenqualitätstests ist.",
      },
      us: {
        name: "Classifyre",
        badge: "Erkennung + gesteuerter Zugriff · 100 % Apache-2.0",
        flow: [
          {
            step: "01 · Ein begrenzter Lesevorgang pro Scan",
            detail:
              "Latest (standardmäßig die 100 neuesten Zeilen), Random oder All + fertige PII-/Secrets-/YARA-Pakete & Regex/GLiNER2/LLM/Python-Detektoren",
          },
          {
            step: "02 · Befundgesteuerte Regeln",
            detail:
              "Befunde steuern Spaltenmaskierung und Ausblendung automatisch neben Verzeichnisgruppen und Fail-Closed-Zeilenfiltern",
          },
          {
            step: "03 · Live maskiertes SQL, BI & MCP",
            detail:
              "Kurzlebige DuckDB-Worker erzwingen Masken vor WHERE/JOIN/GROUP BY für SQL, BI über PG TLS und MCP",
          },
        ],
        takeaway:
          "Ideal, wenn PII-/Secret-Erkennung direkt in live maskiertes SQL, BI und MCP greifen soll — mit schlankem Docker- oder K8s/OpenShift-Stack.",
      },
    },
    scorecard: {
      title: "Fähigkeiten auf einen Blick",
      lede: "Wo DataHub und OpenMetadata führen und wo Classifyre stärker passt.",
      items: [
        {
          dimension: "Breite eingebauter Metadaten-Konnektoren (100+ Tools)",
          them: { level: "native", label: "125 (DataHub) / 106 (OM)" },
          us: { level: "partial", label: "~40+ plus In-App-Python-Notebooks" },
        },
        {
          dimension: "Live maskiertes SQL, BI (PG TLS) und MCP",
          them: { level: "none", label: "Nur Katalog-Vorschauen" },
          us: { level: "native", label: "Masken vor WHERE/JOIN/GROUP BY" },
        },
        {
          dimension: "Integrierte PII- & Secret-Erkennung ohne Plugins",
          them: {
            level: "partial",
            label: "OM Presidio; bei DataHub entfernt",
          },
          us: {
            level: "native",
            label: "Fertige Pakete + lokales GLiNER2/LLM",
          },
        },
        {
          dimension: "100 % Apache-2.0 über Ingestion, Features und Helm",
          them: {
            level: "partial",
            label: "DataHub OSS ja; OM Ingestion Collate 1.0",
          },
          us: {
            level: "native",
            label: "100 % Apache-2.0, keine Bezahlversion",
          },
        },
        {
          dimension: "Einfacher Betrieb (ohne Kafka, ES oder Airflow)",
          them: { level: "none", label: "Multi-Service-Stacks" },
          us: { level: "native", label: "1 Docker oder K8s/OpenShift-Helm" },
        },
        {
          dimension: "Prüfungen ohne Profiling-Abfragen pro Spalte",
          them: {
            level: "partial",
            label: "Profiling: +1 (DataHub) / +3 (OM) Abfragen pro Spalte",
          },
          us: {
            level: "native",
            label: "1 Lesevorgang; Qualitätsregeln = 1 Abfrage pro Tabelle",
          },
        },
        {
          dimension: "Spalten-Lineage über SQL-Views & CRMs",
          them: { level: "supported", label: "Starkes Warehouse-/dbt-SQL" },
          us: {
            level: "native",
            label: "SQL-Ketten + Salesforce/HubSpot/Dynamics",
          },
        },
      ],
    },
    tradeoffs: {
      title: "Ehrliche Stärken und Kompromisse",
      lede: "Jede Open-Source-Plattform trifft Architekturentscheidungen. Kennen Sie sie vor dem POC.",
      themPros: {
        heading: "Wo DataHub & OpenMetadata führen",
        items: [
          "125 OSS-Plugins (DataHub) und 106 OSS-Konnektoren (OpenMetadata) für Warehouses, Orchestratoren und BI",
          "DataHubs Greenlet-Query-Combiner und approximative Distincts halten Cloud-Warehouse-Profiling günstig",
          "OpenMetadata liefert Open-Source-Datenqualitätstests und relationale Profil-Historie ab Werk",
          "Reife Query-Log- und dbt-Lineage für große Analytics-Landschaften",
        ],
      },
      themCons: {
        heading: "Grenzen von DataHub & OpenMetadata",
        items: [
          "Keines von beiden setzt dynamische Spaltenmasken oder Zeilenfilter auf Live-SQL, BI oder MCP durch",
          "DataHub hat seinen eingebauten PII-Klassifikator entfernt und kopiert standardmäßig 20 Beispielwerte/Spalte nach ES",
          "OpenMetadata-Ingestion nutzt Collate Community License 1.0 und sendet ~1 + 3x Spalten SQL-Abfragen pro Tabelle",
          "Schwerere Betriebsstacks (Kafka, Elasticsearch/OpenSearch, Airflow/OMJob)",
        ],
      },
      usPros: {
        heading: "Wo Classifyre führt",
        items: [
          "100 % Apache-2.0 über jede Funktion und das Helm-Chart, selbst betrieben ohne Bezahlversion oder SaaS",
          "Gesteuertes Live-SQL, PostgreSQL-TLS-BI-Gateway und MCP (mit dem Token der angemeldeten Person) samt Masken vor WHERE",
          "Schlanker Stack: ein Docker-Image (ab 4 GB) oder ein OCI-Helm-Chart für Kubernetes 1.28+ und OpenShift 4.15+",
          "In-App-Python-Konnektoren (inkl. Live-SQL via tables()/scan()) und rein additive Source Augmentation",
          "Keine Profiling-Rechnung pro Spalte: Detektoren arbeiten auf einem begrenzten Lesevorgang, und ODCS-Qualitätsregeln (leere, fehlende, ungültige, doppelte Werte, Zeilenzahl, Aktualität, eigenes SQL) werden zu einer Abfrage pro Tabelle",
        ],
      },
      usCons: {
        heading: "Ehrliche Grenzen von Classifyre",
        items: [
          "Schmalere eingebaute Metadaten-Konnektorzahl (~40+ gegenüber 100+)",
          "Schlankeres Spalten-Profiling (keine Histogramme oder Perzentile) und weniger fertige Datenqualitätstests als OpenMetadata",
          "Interaktive SQL-Limits (Standard 10.000 Zeilen, 32 MB, 120 s; 1-Mio.-Live-Leselimit) — keine ETL-Engine",
          "SQL-Abfragen auf Snowflake, BigQuery und Redshift sind deaktivierte Vorschauen; kein gesteuertes SQL für Athena, Trino, Dremio, Hive, ES, OpenSearch oder Kafka",
          "Speichert Scan-Befunde (können gefundene Werte enthalten) und Abfrageergebnisse für 24 h; Owner/Stewards sehen Klartext; direkte DB-Logins müssen entzogen werden",
        ],
      },
    },
    chooseWhen: {
      title: "Welche Plattform passt auf Ihre Shortlist?",
      them: {
        heading: "Wählen Sie DataHub oder OpenMetadata, wenn",
        items: [
          "Sie sofort passive Metadaten-Suche und Query-Log-Lineage über 100+ Systeme brauchen (DataHub)",
          "Sie Open-Source-Datenqualitätstests und Katalog-PII-Tagging suchen (OpenMetadata)",
          "Sie Zugriffs- und Maskierungsregeln bereits anderweitig durchsetzen und kein Live-SQL-/BI-/MCP-Gateway brauchen",
        ],
      },
      us: {
        heading: "Wählen Sie Classifyre, wenn",
        items: [
          "PII- und Secret-Erkennung direkt in live maskiertes SQL, BI-Tools und MCP-Agenten greifen soll",
          "Sie 100 % Apache-2.0 durchgehend ohne kostenpflichtige Enterprise-Edition fordern",
          "Sie auf Docker, Kubernetes oder OpenShift ohne Kafka, Elasticsearch oder Airflow betreiben möchten",
        ],
      },
    },
    rows: [
      {
        aspect: "Ingestion-Lizenz",
        them: "DataHub: Apache-2.0 (Cloud ergänzt Observe) · OpenMetadata: Collate Community License 1.0 (Server/UI Apache-2.0)",
        us: "100 % Apache-2.0 für alle Features, Konnektoren und das Helm-Chart; keine Bezahlversion",
      },
      {
        aspect: "Laufzeit-Infrastruktur",
        them: "DataHub: Kafka + ES + RDBMS · OpenMetadata: RDBMS + ES + Airflow/OMJob",
        us: "Ein Docker-Image (ab 4 GB) oder K8s 1.28+ / OpenShift 4.15+ Helm (PostgreSQL + flüchtige Jobs)",
      },
      {
        aspect: "Profiling & Scannen",
        them: "DataHub: eigener SQLAlchemy-Profiler (GX entfernt v1.8.0) + Combiner · OpenMetadata: sequenziell, ~1+3x Spalten, exakt",
        us: "Sampling Latest (Standard, 100 neueste Zeilen), Random oder All; 1 Abfrage auf eine Tabelle mit 13 Spalten im Live-Test; ODCS-Qualitätsregeln als eine Abfrage pro Tabelle",
      },
      {
        aspect: "PII- & Secret-Erkennung",
        them: "DataHub: integrierter Klassifikator entfernt · OpenMetadata: Presidio + spaCy (50–1.000 Zeilen)",
        us: "Fertige Pakete (PII, Secrets, YARA, Broken Links, Code Security) + Regex, lokales CPU-GLiNER2, LLM",
      },
      {
        aspect: "Live-SQL, BI & MCP",
        them: "Nicht enthalten (nur Katalog-Vorschauen)",
        us: "Flüchtige DuckDB-Worker, PostgreSQL-TLS-BI-Verbindungen, MCP als angemeldete Person; Masken vor WHERE",
      },
      {
        aspect: "Umfang des Leseprotokolls",
        them: "Katalog-Aktivität & Profil-Historie",
        us: "Jede per SQL gelesene Tabelle mit Person protokolliert (andere Lesevorgänge werden nicht protokolliert)",
      },
    ],
    note: "Architektur- und Lizenzangaben stammen aus statischer Prüfung der öffentlichen Commits a627803 und 156ea637. Laufzeitzahlen stammen aus einem Live-Lauf am 06.12.2026 (DataHub v1.9.1, OpenMetadata 2.1.1, Standardeinstellungen). Angaben zu Classifyre entsprechen Release v0.9.20.",
    sources: [
      {
        label: "DataHub-Repository (Commit a627803)",
        href: "https://github.com/datahub-project/datahub",
      },
      {
        label: "OpenMetadata-Repository & ingestion/LICENSE (156ea637)",
        href: "https://github.com/open-metadata/OpenMetadata/blob/156ea637/ingestion/LICENSE",
      },
      {
        label: "DataHub SQL-Profiling-Doku",
        href: "https://docs.datahub.com/docs/metadata-ingestion/docs/dev_guides/sql_profiles",
      },
      {
        label: "OpenMetadata Profiler-Workflow-Doku",
        href: "https://docs.open-metadata.org/latest/how-to-guides/data-quality-observability/profiler/profiler-workflow",
      },
      {
        label: "Classifyre Code-Audit (Dezember 2026)",
        href: "/de/blog/articles/datahub-openmetadata-source-code-audit/",
      },
    ],
  },
  notDo: {
    title: "Was Classifyre nicht ersetzt",
    body: "Classifyre ersetzt keine Bulk-ETL-Engine (SQL-Ergebnisse sind standardmäßig auf 10.000 Zeilen / 32 MB / 120 s begrenzt, mit 1.000.000 Zeilen Live-Leselimit) und keinen reinen 125-Plugin-Metadatengraphen, wenn ausschließlich passives Katalogisieren ohne Live-Zugriffssteuerung gesucht wird. SQL-Abfragen auf Snowflake, BigQuery und Redshift sind standardmäßig deaktivierte Vorschauen (das Scannen von Snowflake ist davon getrennt), und Athena, Trino, Dremio, Hive, Elasticsearch, OpenSearch sowie Kafka bieten kein gesteuertes SQL. Im Leseprotokoll werden ausschließlich per SQL gelesene Tabellenzeilen erfasst, Scan-Befunde und 24-Stunden-Abfrageergebnisse werden gespeichert, Owner und Stewards sehen Originalwerte, und direkte Datenbank-Logins müssen entzogen werden.",
  },
  faq: [
    {
      q: "Nutzt DataHub noch Great Expectations für das SQL-Profiling?",
      a: "Nein. DataHub hat Great Expectations in Version 1.8.0 entfernt und durch einen eigenen SQLAlchemy-Profiler mit Greenlet-Query-Combiner ersetzt. Dateiquellen auf S3, GCS und Azure Blob nutzen PyArrow und Apache DataSketches.",
    },
    {
      q: "Steht OpenMetadata vollständig unter Apache-2.0?",
      a: "Server und Oberfläche stehen unter Apache-2.0, das Paket openmetadata-ingestion (ingestion/LICENSE) steht jedoch unter der Collate Community License 1.0, die interne Nutzung und Anpassungen erlaubt, aber konkurrierendes SaaS ausschließt.",
    },
    {
      q: "Profiliert Classifyre jede Spalte wie OpenMetadata?",
      a: "Nein, bewusst nicht. In unserem Live-Test schickte der OpenMetadata-Profiler 3 Abfragen pro Spalte (39 für eine Tabelle mit 13 Spalten), DataHub 1 pro Spalte; auf Snowflake, BigQuery oder Databricks kostet jede dieser Abfragen Rechenleistung. Classifyre liest pro Scan einmal eine begrenzte Stichprobe und lässt seine Detektoren darauf laufen (Regex, GLiNER2 auf Ihrer eigenen CPU, KI-Detektoren, Python-Prüfungen). Wo Sie Qualitätsprüfungen brauchen, legen Sie ODCS-Regeln für eine Tabelle an; sie laufen als eine Abfrage, nach einem Scan oder nach Zeitplan. Source Augmentation ergänzt jede Quelle um einen eigenen Python-Schritt, um mehr zu lesen, Assets zu taggen oder Lineage zu ergänzen.",
    },
    {
      q: "Kann Classifyre neben DataHub oder OpenMetadata laufen?",
      a: "Ja. Manche Organisationen behalten einen breiten Metadatengraphen für passives Katalogisieren über 100+ Systeme und setzen Classifyre als 100-%-Apache-2.0-Schicht für Erkennung und live maskierten SQL-, BI- und MCP-Zugriff ein.",
    },
  ],
  related: [
    "automated-data-governance",
    "delta-sharing-alternative",
    "data-access-governance",
  ],
};

const deltaSharing: TopicCopy = {
  id: "delta-sharing-alternative",
  name: "Delta Sharing vs. Classifyre – oder beides",
  metaTitle:
    "Delta Sharing vs. Classifyre – oder beides? Getesteter Vergleich (2026)",
  metaDescription:
    "Delta Sharing liefert Dateien, Classifyre liefert gesteuerte Antworten. Nebeneinander auf denselben Delta-Tabellen getestet – und ab v0.9.23 liest Classifyre Delta Shares auch als Quelle, mit PII-Scan, Maskierung und Lineage. 100 % Apache-2.0.",
  keywords: [
    "Delta Sharing Alternative",
    "Classifyre vs Delta Sharing",
    "Delta Sharing ohne Databricks",
    "Delta Sharing selbst gehostet",
    "OpenSharing Server Alternative",
    "Delta Sharing Row Level Security",
    "Delta Sharing Spaltenmaskierung",
    "Zero-Copy Data Sharing Open Source",
    "OpenSharing 0.1.1 Audit",
    "Delta Sharing als Quelle",
    "Delta Sharing Tabellen mit SQL abfragen",
    "Delta Sharing Daten maskieren",
    "Delta Sharing auf personenbezogene Daten scannen",
    "Delta Sharing Lineage",
    "Delta Sharing und Classifyre zusammen",
  ],
  h1: "Delta Sharing vs. Classifyre – oder beides? Dateien, gesteuerte Antworten und wie beide zusammenarbeiten",
  lede: "Delta Sharing (und sein Open-Source-Nachfolger OpenSharing, der gerade bei LF AI & Data eingereicht wird) ist ein starkes offenes Protokoll für das kopierfreie Übertragen großer Datenmengen aus dem Object Storage an Spark oder Python. Classifyre löst die andere Hälfte von Zero-Copy-Sharing: gesteuerte Live-SQL-Abfragen und Data Products über Delta, Iceberg, Parquet, Databricks Delta, PostgreSQL, SQL Server und CRMs – mit automatischer PII-Maskierung, Fail-Closed-Zeilenfiltern, BI-/Excel-/ODBC-Verbindungen, MCP-KI-Agenten und SQL-Leseprotokoll, 100 % Apache-2.0 auf Ihrer eigenen Infrastruktur. Und es ist nicht nur ein Gegeneinander: Ab v0.9.23 liest Classifyre Delta Shares auch als Quelle, damit Empfänger prüfen, maskieren, abfragen und zurückverfolgen können, was ein Partner teilt.",
  demo: "share",
  demoCaption:
    "Fachabteilungen schlagen eine Verknüpfung aus CRM-Kunden und Lakehouse-Bestellungen ohne Rohdatenzugriff vor; das Datenteam veröffentlicht ein gesteuertes Data Product, dessen vererbte Maskierungsgrenze niemand abschwächen kann.",
  mascot: "looking-around",
  mascotAlt: "Architekturvergleich Classifyre vs. Delta Sharing",
  pointsTitle:
    "Wo Delta Sharing und Classifyre unterschiedliche Probleme lösen",
  points: [
    {
      title: "Beides nutzen: einen Delta Share als Classifyre-Quelle lesen",
      body: "Ab v0.9.23 tragen Sie Endpunkt und Bearer-Token aus der Profildatei ein, und Classifyre listet die geteilten Tabellen, scannt sie auf personenbezogene Daten und Secrets, maskiert die gefundenen Spalten und lässt Ihre Leute den Share live mit SQL abfragen – unter Ihren eigenen Zeilenfiltern, Data Products und SQL-Verbindungen. Meldet der Sharing-Server, wo eine Tabelle liegt (OpenSharing tut das), verknüpft Classifyre die geteilte Tabelle in der Lineage mit der Delta-Tabelle in Ihrem Bucket. Durchgängig getestet mit OpenSharing und dem offiziellen delta-sharing-Client.",
      href: docs.deltaSharingSource,
      linkLabel: "Delta Sharing als Quelle",
    },
    {
      title: "Zeilenfilter und Spaltenmaskierung bei jedem Lesezugriff",
      body: "Delta Sharing kennt im Protokoll weder Zeilen- noch Spaltensicherheit; Databricks lehnt das direkte Teilen von Tabellen mit Zeilenfiltern oder Spaltenmasken ab und verlangt dynamische Views auf Anbieterkosten. Classifyre erzwingt automatische PII- und Secret-Maskierung (geschwärzt, letzte vier Stellen, deterministischer Hash, NULL oder Freitext-Bereinigung) sowie Fail-Closed-Zeilenfilter direkt in der Abfrage-Engine – und Data Products erben diese als verbindliche Untergrenze, die nicht einmal ein Mandanten-Admin abschwächen kann.",
      href: docs.dataProducts,
      linkLabel: "So funktionieren Datenprodukte",
    },
    {
      title: "Heute selbst gehostet produktionsreif – kein Demo-YAML-Server",
      body: "Unsere statische Prüfung von delta-io/delta-sharing (Commit e65eb45) und OpenSharing (Commit f8287e3) zeigt: Der alte Referenzserver ist abgekündigt (standardmäßig ohne Authentifizierung, Abhängigkeiten von 2010–2021 wie Jackson 2.6.7 und slf4j 1.6.1), und OpenSharing Server 0.1.1 liefert nur einen Demo-YAML-Katalog, ausschließlich Delta, kein TLS sowie Prefix-weite SAS-/OAuth-URLs auf Azure und GCS. Classifyre liefert UI, Verzeichnis-Sync, Maskierung, SQL-Gateway und Kubernetes-/OpenShift-Helm-Chart vollständig unter Apache-2.0.",
      href: "/de/blog/articles/delta-sharing-opensharing-source-code-audit/",
      linkLabel: "Zum Code-Audit (Dez 2026)",
    },
    {
      title:
        "Zero-Copy über Datenbanken, Lakehouses und CRMs – nicht nur Delta",
      body: "Classifyre liest Tabellen direkt an der Quelle ohne Kopieren und verknüpft bis zu acht Quellen in einer Live-Abfrage: Delta- und Iceberg-Tabellen in S3/MinIO/R2/Azure/GCS, Iceberg-REST-Kataloge, Databricks-Unity-Catalog-Delta-Tabellen, Parquet/CSV/JSON/Avro, PostgreSQL, MySQL, SQL Server, Salesforce, HubSpot, Dynamics 365, Attio, ODBC sowie eigene Python-Konnektoren.",
      href: docs.dataQuery,
      linkLabel: "Abfragbare Quellen & SQL",
    },
    {
      title: "Gezielte SQL-Ergebnisse statt kompletter Datei-Downloads",
      body: "Filter in Delta Sharing sind nur unverbindliche Hinweise zum Datei-Pruning – Empfänger laden ganze Parquet-Dateien herunter und filtern lokal, was Cross-Cloud-Egress-Kosten erzeugt. Classifyre liest nur benötigte Parquet-Spalten und Row-Groups, filtert und aggregiert in Ihrer Infrastruktur und liefert nur das maskierte Ergebnis über TLS an Power BI, Excel, Tableau, DBeaver, ODBC oder MCP-KI-Agenten.",
      href: docs.sqlConnections,
      linkLabel: "SQL-Verbindungen für BI-Tools",
    },
  ],
  detail: {
    title:
      "Datei-Auslieferung außerhalb des Datenpfads vs. gesteuerter SQL-Broker",
    paragraphs: [
      "Jede Stärke und jede Grenze beider Systeme folgt aus einer einzigen Architekturentscheidung. Delta Sharing hält den Server außerhalb des Datenpfads: Der Server prüft ein Bearer-Token, liest das Delta-Log und liefert zeitlich begrenzte URLs oder temporäre Storage-Zugangsdaten zurück, sodass der Empfänger Parquet-Dateien direkt aus S3, ADLS oder GCS lädt. Das ist ideal, wenn ein externer Spark-Cluster viele Gigabyte oder Terabyte einlesen und die Rechenleistung selbst bezahlen soll.",
      "Genau diese Architektur schafft jedoch harte Governance-Lücken für alltägliche Analysen, BI und abteilungsübergreifendes Teilen. Weil der Sharing-Server keine Zeilen sieht, kann er personenbezogene Spalten nicht maskieren, Zeilenfilter nicht ohne separate Tabellen oder materialisierte Views auf Anbieterkosten durchsetzen, keine Delta-Tabelle mit PostgreSQL oder Salesforce verknüpfen und nicht protokollieren, welche Dateien ein Empfänger tatsächlich aus dem Object Storage geladen hat. Im Open-Source-Bereich ist der alte Referenzserver abgekündigt und der neue OpenSharing Server 0.1.1 noch früh im Aufbau und auf Delta beschränkt.",
      "Classifyre steht bewusst im Datenpfad. Jede Abfrage läuft in einem kurzlebigen DuckDB-Worker auf Ihrer Infrastruktur und liest Tabellen direkt an der Quelle ohne Kopieren. Spaltenmasken und Zeilenfilter gelten für die gesamte Abfrage (WHERE, JOIN und GROUP BY), Bedingungen auf maskierte Spalten verlassen Classifyre nie in Richtung Quelle, und jeder Tabellenlesezugriff per SQL wird mit Person und Tool protokolliert. Eigentümer der zugrunde liegenden Tabellen erteilen bei neuen Data Products befristete Freigaben und können den Zugriff mit einem Klick sperren.",
    ],
    href: "/de/blog/articles/delta-sharing-opensharing-source-code-audit/",
    linkLabel: "Zum Commit-basierten Code-Audit (Delta Sharing & OpenSharing)",
  },
  comparison: {
    title: "Classifyre vs. Delta Sharing / OpenSharing: Technischer Vergleich",
    asOf: "Stand Dezember 2026 auf Basis statischer Code-Prüfung von delta-io/delta-sharing (1.5.0, Commit e65eb45), OpenSharing Server (0.1.1, Commit f8287e3), öffentlicher Databricks-Dokumentation und Classifyre v0.9.21.",
    columns: {
      aspect: "Fähigkeit",
      them: "Delta Sharing / OpenSharing",
      us: "Classifyre (v0.9.21)",
    },
    liveTest: {
      mark: "Live-Test · 8. Dez. 2026",
      title: "OpenSharing und Classifyre auf denselben Delta-Tabellen",
      lede: "Ein sehr häufiges Szenario: Ein Händler teilt Bestellungen und Kunden mit seinem Lieferpartner. Dieselben Delta-Tabellen auf S3, einmal über den Open-Source-Server OpenSharing und einmal über Classifyre ausgeliefert, mit Standardeinstellungen. Der Partner hat beide mit den jeweils vorgesehenen Werkzeugen gelesen. Ein Durchlauf auf einem Laptop: eine grobe Orientierung, kein Benchmark.",
      columns: [
        "Was wir geprüft haben",
        "OpenSharing (Delta Sharing)",
        "Classifyre",
      ],
      rows: [
        {
          aspect: "Wer der Partner ist",
          cells: [
            "Wer das Bearer-Token aus der Profildatei hat",
            "Eine namentlich bekannte Person, angemeldet über den Identity-Server",
          ],
        },
        {
          aspect: "Was ein Login liest",
          cells: [
            "Den ganzen Share: 2.400 Kunden, 8 Spalten, 2.400 E-Mail-Adressen und 2.027 IBANs im Klartext",
            "Ein Data Product; die Tabellen dahinter antworten mit table_not_available",
          ],
        },
        {
          aspect: "Nur EU-Zeilen",
          cells: [
            "Nicht im Protokoll. Ein JSON-Hinweis auf die Partitionsspalte reduzierte auf eine Datei; der SQL-Hinweis lieferte alle drei",
            "Zeilenfilter in der Engine: EU 248.763 Bestellungen, UK und US nie sichtbar",
          ],
        },
        {
          aspect: "E-Mail der Kunden",
          cells: [
            "Im Klartext",
            "Deterministischer Hash, weiter verknüpfbar; WHERE email LIKE '%@%' liefert 0",
          ],
        },
        {
          aspect: "Bytes für eine EU-Monatssumme mit 24 Zeilen",
          cells: ["2.901.179 bis 4.436.497 Bytes Parquet", "760 Bytes"],
        },
        {
          aspect: "Transport",
          cells: [
            "Reines HTTP; TLS müssen Sie selbst davorsetzen",
            "TLS 1.3; unverschlüsselte Verbindungen abgelehnt",
          ],
        },
        {
          aspect: "Nach dem Entzug",
          cells: [
            "Das Protokoll antwortet 404, aber ein bereits ausgegebener Dateilink lädt weiter (Links gelten etwa eine Stunde)",
            "Die nächste Abfrage wird abgelehnt",
          ],
        },
        {
          aspect: "Protokoll der Zugriffe",
          cells: [
            "Kein Request-Log; Dateien werden am Server vorbei von S3 geladen",
            "Jeder Tabellenzugriff per SQL, mit Person und Dataset",
          ],
        },
        {
          aspect: "Massendaten, Time Travel, Change Data Feed",
          cells: [
            "Ja: skaliert mit dem Object Storage, der Empfänger zahlt die Rechenleistung",
            "Nein: standardmäßig 10.000 Zeilen / 32 MB / 120 s pro Abfrage",
          ],
        },
        {
          aspect: "Zusammen genutzt",
          cells: [
            "Stellt den Share bereit",
            "Liest ihn als Quelle: 1.496 Funde, Masken beim ersten Scan gesetzt, Live-SQL in etwa 2 s",
          ],
        },
      ],
      figures: [
        {
          src: "/blog/assets/images/delta-sharing-live-egress.webp",
          alt: "Dieselbe Frage, EU-Umsatz pro Monat: Delta Sharing lud im besten Fall 2.901.179 Bytes Parquet herunter; Classifyre schickte dem Partner 760 Bytes, die 24 Ergebniszeilen.",
          caption:
            "Dateien gegen Antworten: dieselbe Frage mit 24 Zeilen, auf der Leitung gemessen.",
        },
        {
          src: "/blog/assets/images/delta-sharing-live-tradeoffs.webp",
          alt: "Unterschiedliche Aufgaben. Delta Sharing gibt dem Partner ganze Tabellen, der Partner rechnet in jeder Größenordnung, mit einem Bearer-Token und ohne Zeilen oder Masken im Protokoll. Classifyre gibt Antworten, berechnet auf Ihrer Seite innerhalb von Standardlimits, an eine Person in einer Gruppe bis zu einem Datum, mit Masken in der Query-Engine.",
          caption: "Dateien für große Mengen, Antworten für Kontrolle.",
        },
        {
          src: "/blog/assets/images/delta-sharing-live-source-findings.webp",
          alt: "Classifyre-Fundseite im Workspace des Partners: 1.496 Funde aus dem ersten Scan eines Delta Shares, 421 kritisch, 771 hoch, 304 mittel.",
          caption:
            "Beides zusammen: der Share als Classifyre-Quelle, 1.496 Funde beim ersten Scan.",
        },
        {
          src: "/blog/assets/images/delta-sharing-live-lineage.webp",
          alt: "Classifyre-Lineage-Ansicht: partner_share.sales.customers, die geteilte Tabelle, über eine VIEW-OF-Kante mit der Delta-Tabelle customers im S3-Lake des Händlers verknüpft.",
          caption:
            "Woher eine geteilte Tabelle kommt: Lineage vom Share zurück zur Delta-Tabelle im Bucket.",
        },
      ],
      note: "Jede Zelle ist ein Ergebnis des Live-Durchlaufs (OpenSharing 0.1.1, delta-sharing-Python-Client 1.5.0, Classifyre mit dem Code dieses Releases). Händler und Partner folgen einem typischen Szenario; Server, Abfragen und Bildschirme sind echt.",
      href: "/de/blog/articles/delta-sharing-opensharing-source-code-audit/",
      linkLabel: "Das Code-Audit hinter den statischen Befunden",
    },
    architecture: {
      title: "Wie Daten zum Empfänger gelangen",
      lede: "Delta Sharing gibt Storage-URLs auf ganze Dateien aus; Classifyre wertet gesteuertes SQL an der Quelle aus und liefert nur maskierte, gefilterte Zeilen.",
      them: {
        name: "Delta Sharing / OpenSharing",
        badge: "Außerhalb des Datenpfads · Datei-Auslieferung",
        flow: [
          {
            step: "1. Authentifizieren",
            detail:
              "Empfänger sendet ein Share-weites Bearer-Token (profile.json) oder ein Databricks-OIDC-Token.",
          },
          {
            step: "2. Dateien listen & signieren",
            detail:
              "Server liest das Delta-Log, wendet unverbindliche Partitions-Hinweise an und signiert Parquet-URLs oder Prefix-Credentials.",
          },
          {
            step: "3. Direkter Storage-Download",
            detail:
              "Client lädt ganze Parquet-Dateien direkt aus S3/ADLS/GCS (für den Sharing-Server unsichtbar) und filtert lokal.",
          },
        ],
        takeaway:
          "Empfänger zahlt Compute und skaliert mit Object Storage – jedoch ohne Maskierung, ohne Zeilenfilter und mit Voll-Datei-Egress.",
      },
      us: {
        name: "Classifyre",
        badge: "Im Datenpfad · Gesteuerter SQL-Broker",
        flow: [
          {
            step: "1. Anmelden & autorisieren",
            detail:
              "Persönliche Identität (OIDC/SAML/Verzeichnisgruppen), persönliche TLS-SQL-Verbindung oder MCP-Token eines angemeldeten Nutzers.",
          },
          {
            step: "2. In-Place-DuckDB-Abfrage",
            detail:
              "Kurzlebiger Worker liest nur benötigte Parquet-Spalten/Row-Groups oder Live-Quellen (bis zu 8 Quellen) samt Masken & Zeilenfiltern.",
          },
          {
            step: "3. Maskiertes Ergebnis & SQL-Audit",
            detail:
              "Kompaktes Ergebnis geht an Web-SQL, Power BI, Excel, Tableau, ODBC oder KI-Agent; der SQL-Tabellenlesezugriff wird protokolliert.",
          },
        ],
        takeaway:
          "Erzwingt PII-Maskierung, verbindliche Masken-Untergrenzen für Data Products, Cross-Source-Joins und SQL-Protokolle – für Analyse/BI statt Bulk-ETL.",
      },
    },
    visualExhibits: {
      mark: "Code-Audit & Messwerte · Dez 2026",
      title:
        "Visueller Überblick: Architektur, OSS-Reife und In-Place-Parquet-Tempo",
      lede: "Zentrale Ergebnisse aus der Code-Prüfung von delta-io/delta-sharing (e65eb45) und OpenSharing (f8287e3) neben Messwerten des In-Place-DuckDB-Workers von Classifyre.",
      figures: [
        {
          src: "/blog/assets/images/delta-sharing-two-architectures.png",
          alt: "Zweispaltiges Architekturdiagramm: Datei-Auslieferung außerhalb des Datenpfads (Delta Sharing / OpenSharing) im Vergleich zu gesteuerten SQL-Data-Products im Datenpfad (Classifyre).",
          caption:
            "Die Position des Servers entscheidet, wer Compute bezahlt – und ob Maskierung und Zeilenfilter überhaupt möglich sind.",
        },
        {
          src: "/blog/assets/images/delta-sharing-oss-audit-matrix.png",
          alt: "Audit-Matrix zum Vergleich von altem delta-sharing-server (abgekündigt, ohne Standard-Auth, Jackson 2.6.7), OpenSharing Server 0.1.1 (nur Delta, Demo-YAML, kein TLS, Prefix-weite Azure/GCS-URLs) und Classifyre v0.9.21 (100 % Apache-2.0, TLS 1.3, 5 Maskierungsarten, 8-Quellen-Joins).",
          caption:
            "Statisches Code-Audit der selbst gehosteten Open-Source-Reife (Stand Dezember 2026).",
        },
        {
          src: "/blog/assets/images/delta-sharing-parquet-worker-timings.png",
          alt: "Balkendiagramm der gemessenen DuckDB-Worker-Abfragezeiten von Classifyre auf einer 60-Mio.-Zeilen-Parquet-Datei (2,5 GB) mit 1 CPU und 2 GiB RAM: SELECT * (10k-Limit) 3 s, GROUP BY 2 Mio. Gruppen 5 s, COUNT/SUM 6 s, Top 20 7 s, GROUP BY 60 Mio. Gruppen mit Disk-Spill 51 s, kein OOM.",
          caption:
            "In-Place-Parquet-Pruning auf einem 1-CPU-/2-GiB-Worker (Entwicklungsstack-Messung, kein Kunden-Benchmark) – interaktive Analysen ohne Voll-Datei-Download.",
          fullWidth: true,
        },
      ],
      note: "Die Befunde zum alten Server stammen aus statischer Code-Prüfung. Im Dezember 2026 haben wir OpenSharing zusätzlich live neben Classifyre auf denselben Delta-Tabellen betrieben: reines HTTP ohne TLS, nur Delta-Tabellen, kein Leseprotokoll und signierte Dateilinks, die nach einem Entzug weiter funktionieren, wurden bestätigt. Alle Dateipfade, Zeilennummern und Python-Client-Befunde finden Sie im vollständigen Audit.",
      href: "/de/blog/articles/delta-sharing-opensharing-source-code-audit/",
      linkLabel: "Zum vollständigen Code-Audit",
    },
    scorecard: {
      title: "Fähigkeiten im Überblick",
      lede: "Der Vergleich bildet den selbst gehosteten Open-Source-Stand ab und kennzeichnet kommerzielle Databricks-Funktionen.",
      items: [
        {
          dimension: "Zero-Copy (keine Tabellenkopien)",
          them: {
            level: "native",
            label: "Direkter Object-Storage-Lesezugriff",
          },
          us: { level: "native", label: "In-Place-SQL & Live-Data-Products" },
        },
        {
          dimension: "Zeilenfilter & Spaltenmaskierung",
          them: { level: "none", label: "Nicht im Protokoll (UC-Views)" },
          us: { level: "native", label: "Auto-Maskierung, Floor & RLS" },
        },
        {
          dimension: "Selbst gehostete OSS-Reife",
          them: { level: "partial", label: "Alt abgekündigt; OS 0.1.x früh" },
          us: { level: "native", label: "100 % Apache-2.0, Docker & Helm" },
        },
        {
          dimension: "Quellenübergreifende Joins (DB + Lake + CRM)",
          them: { level: "none", label: "In OSS nur Delta (Iceberg in UC)" },
          us: { level: "native", label: "Bis zu 8 heterogene Quellen" },
        },
        {
          dimension: "BI, Excel, Tableau & MCP-KI-Agenten",
          them: { level: "partial", label: "PBI Import; Tableau abgekündigt" },
          us: { level: "native", label: "PostgreSQL-TLS & MCP-Server" },
        },
        {
          dimension: "Multi-TB-Spark-ETL & CDF-Streaming",
          them: { level: "native", label: "Skaliert mit S3/ADLS + CDF" },
          us: { level: "none", label: "Nur gesteuerte Analyse-Abfragen" },
        },
      ],
    },
    tradeoffs: {
      title: "Ehrliche Stärken und Grenzen",
      lede: "Beide Werkzeuge ersetzen einander nicht überall – entscheidend ist, ob Sie Massendatentransfer oder gesteuerten Analysezugriff brauchen.",
      themPros: {
        heading: "Wo Delta Sharing / OpenSharing überzeugt",
        items: [
          "Der Server bleibt außerhalb des Datenpfads: Durchsatz skaliert mit Object Storage, Rechenkosten trägt der Empfänger.",
          "Unterstützt Time Travel, Change Data Feed (CDF) und Spark Structured Streaming für inkrementelle Synchronisation.",
          "Ausgereiftes kommerzielles Ökosystem in Databricks Unity Catalog inkl. D2D-Sharing, SAP BDC Connect und Snowflake über Iceberg REST.",
        ],
      },
      themCons: {
        heading: "Wo Delta Sharing / OpenSharing Grenzen hat",
        items: [
          "Keine Zeilen- oder Spaltensicherheit im Protokoll; Databricks lehnt das direkte Teilen maskierter oder zeilengefilterter Tabellen ab.",
          "Selbst gehostetes Open Source ist unreif: der alte Referenzserver ist abgekündigt (2010–2021-Abhängigkeiten), und OpenSharing Server 0.1.1 bietet nur Demo-YAML, ausschließlich Delta, kein TLS und Prefix-weite SAS-/OAuth-URLs auf Azure und GCS.",
          "Es werden ganze Parquet-Dateien geladen (Filter sind nur Hinweise), was Cross-Cloud-Egress, unvollständige Download-Audits und eingeschränkten BI-Support verursacht.",
        ],
      },
      usPros: {
        heading: "Wo Classifyre überzeugt",
        items: [
          "100 % Apache-2.0 ohne Enterprise-Paywall: vollständige UI, Verzeichnis-Sync, automatische PII-/Secret-Erkennung, Maskierung, Zeilenfilter, Data Products (ODPS v1.1 + ODCS v3.2) und Kubernetes-/OpenShift-Helm-Chart.",
          "Data Products führen Live-Abfragen über bis zu 8 Quellen (Delta, Iceberg, Parquet, Databricks Delta, PostgreSQL, MySQL, SQL Server, CRMs) aus – oder binden externe dbt-/Databricks-Tabellen ein – und vererben Quellmasken als unabschwächbare Untergrenze.",
          "Persönliche, befristete und widerrufbare PostgreSQL-TLS-Verbindungen für Power BI, Excel, Tableau, DBeaver und ODBC sowie MCP-KI-Agenten im Berechtigungsrahmen der angemeldeten Person.",
          "Jeder Tabellenlesezugriff per SQL wird mit Person, Verbindung/Tool und Data Product protokolliert; Tabelleneigentümer erteilen befristete Freigaben und können mit einem Klick sperren.",
        ],
      },
      usCons: {
        heading: "Ehrliche Grenzen von Classifyre",
        items: [
          "Für gesteuerte Analyse-, BI-, Export- und KI-Abfragen gebaut – nicht für Multi-TB-Spark-ETL. Standard-SQL-Limits sind 10.000 Zeilen / 32 MB und 120 s (anpassbar; Exporte 1–10 Mio. Zeilen), und Ihre Infrastruktur stellt die DuckDB-Worker.",
          "Liest Delta Shares als Empfänger (ab v0.9.23), stellt das Delta-Sharing-Protokoll aber nicht selbst bereit: keine profile.json für eigene Empfänger, kein CDF, kein Time Travel, kein Spark-Streaming. Ein Bridge-Rezept zum Selbstbetrieb kann kleine gesteuerte Antworten über das Protokoll ausliefern; es ist nicht Teil des Produkts.",
          "Bei Databricks sind nur Unity-Catalog-Delta-Tabellen abfragbar (keine Views). Engines wie Athena, Trino, Dremio, Hive, Elasticsearch, OpenSearch und Kafka bieten kein gesteuertes SQL.",
        ],
      },
    },
    chooseWhen: {
      title: "Wann Delta Sharing – und wann Classifyre",
      them: {
        heading: "Wählen Sie Delta Sharing / OpenSharing, wenn …",
        items: [
          "Sie bereits Databricks Unity Catalog betreiben und Gigabyte oder Terabyte direkt an externe Spark-, Databricks-, Snowflake- oder SAP-BDC-Systeme liefern müssen.",
          "Empfänger die gesamte Rechenleistung übernehmen und Change Data Feed (CDF) oder Time Travel benötigen.",
          "Eigene kuratierte Tabellen oder Databricks-Kosten für materialisierte dynamische Views für Sie akzeptabel sind.",
          "Ein Partner Ihnen einen Delta Share schickt – und Sie auf Ihrer Seite Classifyre ergänzen, um das Erhaltene zu prüfen, zu maskieren und zu steuern.",
        ],
      },
      us: {
        heading: "Wählen Sie Classifyre, wenn …",
        items: [
          "Sie Zero-Copy-Sharing mit automatischer PII-Maskierung, deterministischen Hash-Joins und Fail-Closed-Zeilenfiltern bei jedem Zugriff brauchen.",
          "Sie eine produktionsreife, 100 % offene Apache-2.0-Plattform auf Docker, Kubernetes oder OpenShift ohne Databricks-Bindung betreiben wollen.",
          "Fachbereiche Power BI, Excel, Tableau, SQL oder MCP-KI-Agenten nutzen und Delta- oder Iceberg-Tabellen live mit PostgreSQL, SQL Server, MySQL oder CRMs verbinden möchten.",
        ],
      },
    },
    rows: [
      {
        aspect: "Open-Source-Eigenbetrieb",
        them: "Alter Server abgekündigt; OpenSharing Server 0.1.1 nur Delta, Demo-YAML, kein TLS",
        us: "100 % Apache-2.0, ein Docker-Image (ab 4 GB) und Kubernetes-/OpenShift-Helm-Chart mit IdP-Sync und TLS 1.3",
      },
      {
        aspect: "Zeilenfilter & Spaltenmaskierung",
        them: "Nicht im Protokoll; Databricks sperrt das Teilen maskierter/RLS-Tabellen (Workaround: dynamische Views auf Anbieterkosten)",
        us: "Automatische klassifikationsbasierte Masken (5 Modi) + Fail-Closed-Zeilenfilter; strikte Vererbung in Data Products",
      },
      {
        aspect: "Unterstützte Quellen",
        them: "Nur Delta-Tabellen in OSS 0.1.1 (Iceberg, Volumes, Modelle im kommerziellen Databricks)",
        us: "Delta, Iceberg, Parquet/CSV/JSON/Avro, Iceberg REST, Databricks Delta, PostgreSQL, MySQL, SQL Server, CRMs, ODBC, eigenes Python",
      },
      {
        aspect: "Quellenübergreifende Joins",
        them: "Keine im Server (Empfänger verknüpft geladene Dateien lokal)",
        us: "Bis zu 8 heterogene Quellen in einer Live-Abfrage oder einem Data Product",
      },
      {
        aspect: "Datentransfer & Egress",
        them: "Ganze Parquet-Dateien direkt aus dem Object Storage; Filter nur unverbindliche Hinweise",
        us: "Parquet-Spalten-/Row-Group-Pruning plus Filterung und Aggregation auf dem Server; nur maskierte Ergebniszeilen verlassen die Infrastruktur",
      },
      {
        aspect: "BI-, SQL- & KI-Agenten-Zugriff",
        them: "Spark, Python, Power BI (Import, 1 Mio. Standard); Tableau abgekündigt; kein gesteuertes MCP",
        us: "PostgreSQL-TLS-Endpunkt (Power BI Import, Excel, Tableau, DBeaver, JDBC/ODBC) + gesteuerte MCP-KI-Agenten",
      },
      {
        aspect: "Audit-Protokoll",
        them: "Server loggt nur Metadaten-/Query-Aufrufe; echte Datei-Downloads erfordern Storage-Access-Logs",
        us: "Jeder Tabellenlesezugriff per SQL wird mit angemeldetem Nutzer, Verbindung/Tool und Data Product protokolliert",
      },
      {
        aspect: "Massendurchsatz & CDF",
        them: "Skaliert mit Object Storage; Time Travel, CDF und Spark-Streaming; Empfänger zahlt Compute",
        us: "Begrenzte Analyse-Abfragen (10.000 Zeilen / 32 MB Standard, Exporte 1–10 Mio. Zeilen); aktueller Stand; eigene Worker",
      },
    ],
    note: "Beides zusammen: Ab v0.9.23 liest Classifyre Delta Shares als Quelle (Empfängerseite). Governance gilt für Abfragen über Classifyre (direkte Analysten- und Sammel-BI-Logins auf den Quellsystemen müssen entzogen werden). Classifyre speichert Scan-Funde (die gefundene Werte enthalten können) sowie Abfrageergebnisse für 24 Stunden auf Ihrer eigenen Infrastruktur.",
    sources: [
      {
        label: "delta-io/delta-sharing (Commit e65eb45)",
        href: "https://github.com/delta-io/delta-sharing",
      },
      {
        label: "OpenSharing-IO/OpenSharing (Commit f8287e3)",
        href: "https://github.com/OpenSharing-IO/OpenSharing",
      },
      {
        label: "Classifyre Code-Audit (Dez 2026)",
        href: "/de/blog/articles/delta-sharing-opensharing-source-code-audit/",
      },
      { label: "Classifyre-Doku: Datenprodukte", href: docs.dataProducts },
      { label: "Classifyre-Doku: SQL-Verbindungen", href: docs.sqlConnections },
      {
        label: "Classifyre-Doku: Delta Sharing als Quelle",
        href: docs.deltaSharingSource,
      },
      {
        label: "Delta-Sharing-Bridge-Rezept (nicht Teil des Produkts)",
        href: docs.deltaSharingBridge,
      },
    ],
  },
  notDo: {
    title: "Was Classifyre nicht tut",
    body: "Classifyre ist kein Multi-Terabyte-ETL-Transport und bietet keinen externen Delta-Sharing-REST-Endpunkt (keine profile.json-Dateien, kein Change Data Feed, kein Time Travel und kein Spark Structured Streaming); ab v0.9.23 liest es Delta Shares als Empfänger, und eine selbst betriebene Bridge kann kleine gesteuerte Antworten über das Protokoll ausliefern. Bei Databricks sind nur Unity-Catalog-Delta-Tabellen abfragbar (keine Views). Engines wie Athena, Trino, Dremio, Hive, Elasticsearch, OpenSearch oder Kafka bieten kein gesteuertes SQL. Geplante Aktualisierungen in den Workspace-Storage (Parquet/Delta) sowie externe Sharing-Protokolle sind unter „Coming next“ geplant und heute nicht ausgeliefert. Im Leseprotokoll werden ausschließlich per SQL gelesene Tabellenzeilen erfasst, nicht jeder Metadaten-Aufruf. Power BI funktioniert am besten im Import-Modus (DirectQuery dauert pro Visual Sekunden), und das Entfernen im Firmenverzeichnis stoppt SQL-Verbindungen nach spätestens 30 Tagen – das Deaktivieren im Identity-Server beendet sie innerhalb einer Minute.",
  },
  faq: [
    {
      q: "Delta Sharing oder Classifyre – oder beides?",
      a: "Beides. Delta Sharing ist das richtige Werkzeug, um ganze Tabellen in großen Mengen zu übertragen; Classifyre ist das richtige Werkzeug, um gesteuerte Antworten mit Masken und Zeilenfiltern zu liefern. Ab v0.9.23 liest Classifyre Delta Shares auch als Quelle: Der Empfänger eines Shares kann ihn auf personenbezogene Daten prüfen, maskieren und seinen eigenen Leuten nur das geben, was sie brauchen.",
    },
    {
      q: "Kann Classifyre einen Delta Share lesen?",
      a: "Ja, ab v0.9.23. Legen Sie eine Delta-Sharing-Quelle mit Endpunkt und Bearer-Token aus der erhaltenen Profildatei an. Classifyre listet jede geteilte Tabelle, die das Token sieht, scannt sie auf personenbezogene Daten und Secrets und fragt sie live mit SQL ab; jede Abfrage holt beim Sharing-Server die aktuellen Dateien der Tabelle und liest nur die benötigten Spalten und Row Groups. Standardmäßig lehnt die Quelle Server und Dateilinks ohne HTTPS, Links auf private oder interne Adressen und Weiterleitungen ab. Sie funktioniert mit Databricks, OpenSharing und anderen Delta-Sharing-Servern und wurde durchgängig mit OpenSharing getestet.",
    },
    {
      q: "Kann ich sehen, welche meiner Tabellen ein Delta Share offenlegt?",
      a: "Ja, wenn der Sharing-Server meldet, wo jede geteilte Tabelle liegt, wie es OpenSharing tut. Fügen Sie Ihren eigenen Share als Delta-Sharing-Quelle in dem Workspace hinzu, der Ihren Bucket bereits scannt, und Classifyre verknüpft jede geteilte Tabelle in der Lineage mit der Delta-Tabelle, aus der sie stammt – samt den Funden beider. Ein Empfänger ohne Zugriff auf Ihren Bucket sieht nur, wo die Daten liegen.",
    },
    {
      q: "Kann ein Werkzeug, das nur Delta Sharing spricht, maskierte Classifyre-Daten lesen?",
      a: "Ja, mit einer kleinen Bridge, die Sie selbst betreiben; sie ist nicht in Classifyre eingebaut. Die Bridge beantwortet das Delta-Sharing-Protokoll über die Classifyre-SQL-Verbindung einer Person, sodass der offizielle delta-sharing-Client (zum Beispiel pandas load_as_pandas) nur maskierte, zeilengefilterte Zeilen erhält und jeder Tabellenzugriff unter dieser Verbindung protokolliert wird. Jede Tabelle ist eine Abfrageantwort innerhalb der Limits der Verbindung (standardmäßig 10.000 Zeilen), ohne Time Travel oder Change Data Feed. Für große Mengen nutzen Sie Delta Sharing selbst.",
    },
    {
      q: "Kann Classifyre Delta Sharing ersetzen, wenn wir bereits Databricks nutzen?",
      a: "Es kommt auf den Anwendungsfall an. Behalten Sie Databricks Delta Sharing für Multi-TB-Spark-Transfers, Change-Data-Feed-Pipelines oder Marketplace-Sharing. Nutzen Sie Classifyre neben Databricks, wenn Fachabteilungen, BI-Tools (Power BI, Excel, Tableau) oder KI-Agenten maskierte, zeilengefilterte Datensätze benötigen, die Databricks-Delta-Tabellen live mit PostgreSQL, SQL Server oder CRMs verbinden – ohne Kosten für materialisierte dynamische Views oder Tabellenkopien.",
    },
    {
      q: "Können wir einen Datensatz heute schon mit externen Prüfern oder Partnern teilen?",
      a: "Ja, für bekannte externe Partner, Kunden oder Prüfer. Legen Sie im Identity-Server eine isolierte Gruppe (z. B. /partner oder /pruefer) mit befristeter Berechtigung für einen Workspace oder ein Data Product an und geben Sie persönliche, ablaufende SQL-Verbindungen oder Web-Zugang aus. Alle Spaltenmasken und Zeilenfilter greifen automatisch; das Deaktivieren im Identity-Server stoppt den Zugriff innerhalb einer Minute. Für öffentliche Datenmarktplätze mit tausenden anonymen Empfängern ist ein Datei-Auslieferungsprotokoll die bessere Wahl.",
    },
    {
      q: "Kopiert Classifyre unsere Tabellen, wenn wir ein Data Product erstellen?",
      a: "Nein. Live-Abfrage-Data-Products laufen bei jedem Lesezugriff direkt auf den Quelltabellen, und externe Data Products binden bereits von dbt, Databricks oder Spark materialisierte Tabellen ein – es entstehen keine Kopien in einem weiteren Warehouse. Classifyre speichert jedoch Scan-Funde (die gefundene Werte enthalten können) sowie Abfrageergebnisse (24 Stunden Aufbewahrung) auf Ihrer eigenen Infrastruktur.",
    },
    {
      q: "Kann ein Mandanten-Admin oder Publisher eine Maske in einem Data Product entfernen?",
      a: "Nein. Data Products erben Spaltenklassifikationen, Masken, Restricted-Sperren und Zeilenfilter der zugrunde liegenden Tabellen als verbindliche Untergrenze. Niemand – nicht einmal ein Mandanten-Admin – kann eine Spalte weniger streng anzeigen als geerbt. Tabelleneigentümer erteilen zudem eine befristete Freigabe und können ein Data Product jederzeit sperren.",
    },
  ],
  related: [
    "unity-catalog-alternative",
    "data-access-governance",
    "immuta-alternative",
  ],
};

const automatedGovernance: TopicCopy = {
  id: "automated-data-governance",
  name: "Automatisierte Data Governance",
  metaTitle:
    "Data Governance nach dem Ausnahmeprinzip: Kontrollierte Agenten & Live-Maskierung",
  metaDescription:
    "Data Governance für hunderte Tabellen ohne Klick-Müdigkeit und Duplikate: maskierte Zugriffe und Data-Product-Freigaben automatisch prüfen, zertifizierte Data Products wiederverwenden und ODCS-Qualität mit Human-in-the-Loop überwachen.",
  keywords: [
    "automatisierte data governance",
    "data governance nach dem ausnahmeprinzip",
    "datenzugriff automatisch freigeben",
    "daten wildwuchs stoppen",
    "human in the loop data governance",
    "odcs datenqualität triage",
    "open source governance agent",
  ],
  h1: "Data Governance nach dem Ausnahmeprinzip — mit Live-Maskierung und menschlicher Prüfung.",
  lede: "Manuelle Ticket-Freigaben scheitern, sobald hunderte Tabellen und KI-Assistenten auf Daten zugreifen wollen. Mit selbst gehosteten Governance-Agenten gibt Classifyre sichere, maskierte Anfragen und Data-Product-Freigaben auf Basis harter Engine-Masken automatisch frei, prüft vor neuen Vorschlägen auf bestehende zertifizierte Data Products und analysiert fehlerhafte Quellen sowie ODCS-Qualitätsregeln — während jeder Klartext-, Restricted- oder Grenzfall an einen Menschen eskaliert, ohne jemals in Quelldatenbanken zurückzuschreiben.",
  demo: "agents",
  demoCaption:
    "Wechseln Sie zwischen den drei Live-Workflows: (1) maskierte Anfragen automatisch freigeben und Klartext eskalieren, (2) bestehende zertifizierte Data Products vor Duplikaten prüfen und (3) ODCS-Qualitätsfehler sowie defekte Scans ohne Quell-Schreibzugriffe analysieren.",
  mascot: "looking-at-you",
  mascotAlt:
    "Mr. Fyre prüft Regeln für Data Governance nach dem Ausnahmeprinzip",
  pointsTitle:
    "Warum manuelle Freigaben nicht skalieren — und wie sichere Automatisierung hilft.",
  points: [
    {
      title: "Schluss mit Klick-Müdigkeit dank harter Engine-Maskierung",
      body: "Wenn Stewards jede Routineanfrage einzeln abnicken müssen, entsteht Durchwinken im Ticket-Stau – und Teams exportieren Schatten-CSVs. Weil Classifyre Spaltenmasken (gehasht, letzte vier, geschwärzt, verborgen) und Zeilenfilter direkt in der DuckDB-Abfrage-Engine erzwingt, lassen sich maskierte Routineanfragen sicher automatisieren, sodass Menschen nur echte Klartext- oder Restricted-Ausnahmen prüfen.",
      href: docs.agents,
      linkLabel: "Doku: Automatisierte Agenten",
    },
    {
      title: "Prüfen vor Erstellen: Daten-Wildwuchs stoppen",
      body: "In wachsenden Unternehmen entstehen schnell fünf fast identische Versionen von customers. Bei jedem vorgeschlagenen Datenprodukt sucht der Agent zuerst in den bestehenden zertifizierten, empfiehlt das passende und prüft die vererbten Masken, bevor ein Duplikat entsteht.",
      href: docs.dataProducts,
      linkLabel: "Datenprodukte",
    },
    {
      title:
        "Kontrollierte Qualitäts- & Quellen-Triage — nie stilles Überschreiben",
      body: "Datenteams misstrauen zu Recht Black-Box-KI, die still produktive Tabellen verändert oder fehlschlagende Tests abschwächt. Schlägt eine ODCS-Qualitätsregel oder ein Scan fehl, prüft der Agent Logs, Spalten-Lineage und betroffene nachgelagerte Data Products, korrigiert sichere Classifyre-Scaneinstellungen nach Verbindungstest oder legt eine reversible Empfehlung im Dashboard ab – ohne je in Quelldatenbanken zu schreiben.",
      href: docs.agentsCreating,
      linkLabel: "Vorlagen & Trockenlauf",
    },
    {
      title: "Live-Owner-Rechte & getrennte Audit-Herkunft",
      body: "Jeder Agent gehört genau einer realen Person und prüft deren aktive IAM-Rollen und Asset-Verantwortung bei jedem einzelnen Lauf live – fallen Rechte weg, stoppt der Agent sofort. Destruktive Aktionen (Quellen löschen, Befunde leeren, Rechte eskalieren) sind hart gesperrt, Stundenlimits begrenzen Kosten und Einstellungen → Aktivität markiert jede Aktion im Kanal Agent als Owner · über Agentenname.",
      href: docs.agentsSafety,
      linkLabel: "Rechte, Sicherheit & Aktivität",
    },
  ],
  visualExhibits: {
    mark: "Architektur & Schutzgrenzen",
    title: "Deterministische Schutzplanken außerhalb des LLM",
    lede: "Automatische Freigaben sind nur sicher, weil Maskierung, Zeilenfilter, Live-Rechteprüfung und die Nur-Lese-Grenze zu Quelldatenbanken im Code erzwungen werden – nicht durch Modell-Einschätzung.",
    figures: [
      {
        src: "/marketing/diagrams/automated-governance-architecture-de.svg",
        alt: "Architekturdiagramm: Workspace-Ereignisse durchlaufen die Live-Rechteprüfung und begrenzte Governance-Agenten, verzweigen in Engine-geschützte Routineaktionen oder Dashboard-Eskalation und werden im Agent-Kanal ohne Quell-Schreibzugriffe protokolliert.",
        caption:
          "Ereignisgesteuerte Governance nach dem Ausnahmeprinzip: Live-IAM-Prüfung je Lauf, hart gesperrte Lösch-Tools, eigener Agent-Audit-Kanal und strikte Nur-Lese-Grenze zu Quelldatenbanken.",
        fullWidth: true,
      },
      {
        src: "/marketing/diagrams/automated-governance-trust-tiers-de.svg",
        alt: "Dreistufiges Autonomie-Modell: Stufe 01 Trockenlauf (Nur Lesen), Stufe 02 Lesen und zur Prüfung melden, Stufe 03 Begrenzt handeln nach dem Ausnahmeprinzip, abgesichert durch fünf deterministische Schutzplanken.",
        caption:
          "Schrittweise einführen: Regeln im Trockenlauf ohne Änderungen testen, danach Empfehlungen unter Dashboard → Wartet auf Sie sammeln und erst zuletzt gezielte Handlungsbereiche aktivieren.",
        fullWidth: true,
      },
    ],
    note: "Live verifiziert auf Classifyre v0.10.x mit Lakehouse-Lab-PostgreSQL- und S3-Tabellen über alle Workflows: Zugriffs-Freigabe, Data-Product-Reuse, ODCS-Qualitätsverstöße und Scan-Wiederherstellung.",
    href: docs.agents,
    linkLabel: "Leitfaden Automatisierte Agenten öffnen",
  },
  detail: {
    title: "So funktioniert der schrittweise Rollout in der Praxis",
    paragraphs: [
      "Starten Sie ohne Risiko im Trockenlauf (Dry Run). Wählen Sie eine fertige Vorlage — Access Request Reviewer, Data Product Proposal Triage, Data Quality Watchdog, Failed Scan Auto-Fixer oder Finding Spike Triage — formulieren Sie Ihre Regeln in klarem Deutsch oder Englisch und testen Sie im Nur-Lese-Modus auf echtem Workspace-Kontext. Alle Schreib-Tools bleiben dabei deaktiviert.",
      "Im nächsten Schritt aktivieren Sie nur Lesebereiche: Bei jedem passenden Ereignis prüft der Agent Masken, bestehende Datasets, Lineage oder Scan-Logs und legt eine kompakte Empfehlung unter Dashboard → Wartet auf Sie ab. So behalten Menschen jede finale Entscheidung und verkürzen die Prüfzeit von zwanzig Minuten auf wenige Sekunden.",
      "Sobald das Team den Regeln vertraut, schalten Sie Handeln gezielt nur für Bereiche frei, für die Sie selbst Rechte besitzen — etwa maskierte 90-Tage-Freigaben oder sichere maskierte Data-Product-Freigaben auf eigene Tabellen, Verknüpfung passender zertifizierter Data Products oder sichere Korrekturen an Scan-Konfigurationen nach bestandenem Verbindungstest. Jeder Lauf ist stündlich gedeckelt, nach Token und Kosten erfasst und im zentralen Aktivitätsprotokoll getrennt sichtbar.",
    ],
    href: docs.agentsSafety,
    linkLabel: "Sicherheitsmodell & gesperrte Aktionen ansehen",
  },
  notDo: {
    title: "Was Classifyres Governance-Agenten bewusst nicht tun",
    body: "Klare Grenzen zählen mehr als KI-Versprechen. Automatisierte Agenten schreiben niemals in Ihre Quelldatenbanken zurück und verändern keine produktiven Quelltabellen — sie arbeiten ausschließlich innerhalb der Governance-, Dataset- und Scan-Schicht von Classifyre. Sie geben niemals unmaskierten Zugriff auf Restricted-Spalten automatisch frei (nur Owner und Stewards einer Tabelle oder Quelle sehen Restricted-Werte im Klartext; Owner und Stewards sehen auf ihren eigenen Assets stets Klartext). Das Leseprotokoll erfasst Tabellenlesezugriffe per SQL, nicht jeden einzelnen UI-Aufruf. Wenn Sie einen externen LLM-Anbieter für Agenten anbinden, verlassen die dorthin gesendeten Prompts und Tool-Ergebnisse Ihre Infrastruktur – für vollständige Datensouveränität nutzen Sie einen lokalen oder im eigenen Rechenzentrum betriebenen OpenAI-kompatiblen Endpunkt. Classifyre verfügt derzeit noch nicht über eine SOC-2- oder ISO-27001-Zertifizierung.",
  },
  faq: [
    {
      q: "Warum ist die automatische Freigabe maskierter Zugriffe hier sicher, in einem reinen Datenkatalog aber nicht?",
      a: "Passive Metadaten-Kataloge sitzen nicht im Abfragepfad – eine Freigabe im Katalog muss erst über externe Skripte oder Datenbankrollen umgesetzt werden. Classifyre erzwingt Spaltenmasken (geschwärzt, letzte vier, gehasht, leer, verborgen) und Fail-Closed-Zeilenfilter direkt in der DuckDB-Engine über SQL-Editor, BI-Verbindungen, Data Products und MCP. Auch eine automatisch freigegebene maskierte Rolle kann daher niemals rohe PII oder Restricted-Spalten preisgeben.",
    },
    {
      q: "Kann ein Agent Rechte ausweiten oder weiterlaufen, wenn jemand das Team verlässt?",
      a: "Nein. Jeder Agent gehört strikt der angemeldeten Person, die ihn erstellt hat (selbst ein Workspace-Admin kann keinen Agenten im Namen einer anderen Person anlegen oder ändern). Bei jedem Lauf prüft Classifyre live die aktuellen IAM-Rollen und Asset-Verantwortlichkeiten des Owners; fallen Rechte oder Eigentümerschaft weg, stoppt der Agent sofort. Destruktive Aktionen wie Quellen löschen oder Befunde leeren sind hart gesperrt.",
    },
    {
      q: "Wie verhindert „Prüfen vor Erstellen“ doppelte Datenprodukte?",
      a: "Schlägt jemand ein Datenprodukt vor, durchsucht der Agent „Data Product Proposal Triage“ zuerst die vorhandenen Datenprodukte im Workspace. Deckt ein zertifiziertes die gewünschten Tabellen und Spalten bereits ab, legt der Agent dem Team einen Hinweis mit dessen Namen ins Dashboard, statt dass ein Duplikat entsteht.",
    },
    {
      q: "Verändert die Qualitäts- oder Quellen-Triage jemals unsere produktiven Quelldatenbanken?",
      a: "Niemals. Classifyre verbindet sich rein lesend mit Quelldatenbanken. Schlägt eine ODCS-Qualitätsregel fehl, prüft der Data Quality Watchdog letzte Scans, Spalten-Lineage und alle nachgelagerten Data Products und legt eine verständliche Handlungsempfehlung im Dashboard ab. Der Failed Scan Auto-Fixer korrigiert nur sichere Classifyre-Quelleneinstellungen (etwa einen falschen Port) nach erfolgreichem Verbindungstest.",
    },
    {
      q: "Lassen sich Governance-Agenten komplett selbst gehostet ohne OpenAI oder Anthropic betreiben?",
      a: "Ja. Agenten nutzen das Modell, das Sie unter Einstellungen → KI & Modelle hinterlegen — inklusive lokaler oder im eigenen Rechenzentrum betriebener OpenAI-kompatibler Endpunkte (z. B. vLLM, Ollama oder privates VPC-Gateway). Nur wenn Sie bewusst eine externe LLM-API anbinden, verlassen Prompts Ihre Umgebung.",
    },
  ],
  related: [
    "data-access-governance",
    "immuta-alternative",
    "datahub-openmetadata-comparison",
  ],
};

const purview: TopicCopy = {
  id: "microsoft-purview-alternative",
  name: "Classifyre vs. Microsoft Purview",
  metaTitle:
    "Microsoft Purview Data Governance Alternative (Ende Nov. 2027) | Classifyre",
  metaDescription:
    "Microsoft Purview Data Governance (Unified Catalog & Data Map) endet am 12. November 2027 – neue Konten sind bereits gesperrt. Vergleichen Sie Microsoft Fabric mit Classifyres Fabric-freier 100-%-Apache-2.0-Alternative für SQL Server, Entra ID, Power BI & Bitol ODPS/ODCS Data Products.",
  keywords: [
    "Microsoft Purview Alternative",
    "Microsoft Purview Data Governance Einstellung",
    "Microsoft Purview Unified Catalog Alternative",
    "Microsoft Purview Data Map Alternative",
    "Fabric-freie Purview Migration",
    "Open Source Microsoft Purview Alternative",
    "SQL Server Power BI Data Governance",
    "Souveräne Datenprodukte Apache-2.0",
  ],
  h1: "Microsoft Purview Data Governance endet am 12. Nov. 2027: Ihr Fabric-freier Open-Source-Ausstieg",
  lede: "Am 12. November 2026 kündigte Microsoft das Ende von Microsoft Purview Data Governance (Unified Catalog und Data Map) zum 12. November 2027 an – neue Konten sind ab sofort gesperrt, während Microsoft 365 Purview Security & Compliance unberührt bleibt. Für hybride SQL-Server-, PostgreSQL-, CRM- und Power-BI-Landschaften, die nicht komplett in Microsoft Fabric umziehen möchten, bietet Classifyre eine zu 100 % quelloffene (Apache-2.0), selbst betriebene Alternative aus Österreich mit nativem Entra-ID-Sync, Live-Maskierung und Linux Foundation / Bitol ODPS v1.1 + ODCS v3.2 Datenprodukten.",
  demo: "access",
  demoCaption:
    "Entra-ID-Gruppen direkt auf SQL Server, PostgreSQL, CRM und Power BI abgebildet – mit Live-Zeilenfiltern und Spaltenmaskierung.",
  mascot: "looking-at-you",
  mascotAlt: "Classifyre vs. Microsoft Purview Vergleich",
  pointsTitle:
    "Warum hybride Microsoft-Landschaften nach Purview über Fabric hinausschauen",
  points: [
    {
      title: "Klare Abgrenzung: Data Governance endet, M365 Compliance bleibt",
      body: "Die Abkündigung betrifft gezielt Microsoft Purview Data Governance (Unified Catalog & Data Map) zum 12. November 2027 – ohne automatische Migration und mit nur teilweiser Parität für Nicht-Fabric-Quellen. Microsoft 365 Information Protection, DLP und eDiscovery laufen unverändert weiter.",
      href: "https://learn.microsoft.com/en-us/purview/data-governance-faq",
      linkLabel: "Microsoft Purview Retirement FAQ",
    },
    {
      title:
        "Entra ID, SQL Server, Dynamics 365 & Power BI behalten – ohne Fabric-Zwang",
      body: "Classifyre synchronisiert Microsoft Entra ID und Active Directory, fragt SQL Server mit nativem Pushdown gemeinsam mit PostgreSQL, MySQL, Dynamics 365, Salesforce, dbt-/Databricks-Gold-Tabellen und Parquet ab und liefert Daten über persönliche TLS-Verbindungen direkt an Power BI und Excel.",
      href: docs.directory,
      linkLabel: "Entra ID & AD verbinden",
    },
    {
      title: "Selbstprüfende Datenprodukte statt passiver Katalog-Labels",
      body: "Purview Data Map inventarisierte Metadaten, maskierte aber keine quellenübergreifenden Live-SQL-Abfragen. Classifyre setzt Linux Foundation / Bitol ODPS v1.1.0 Data Products und ODCS v3.2.0 Datenverträge zur Abfragezeit durch – mit unveränderlichen Masken-Untergrenzen, Restricted-Sperren, Owner-Freigabe und Live-Zertifizierung.",
      href: "/de/data-products/",
      linkLabel: "Data Products entdecken",
    },
    {
      title: "100 % Apache-2.0 Open Source – souverän auf eigenen Servern",
      body: "Starten Sie lokal mit Docker oder produktiv per Helm auf Kubernetes und OpenShift – On-Premises, im eigenen Rechenzentrum oder in Ihrer Azure-VPC, ohne Nutzerlizenzen und ohne US-Cloud-Bindung.",
      href: docs.deployment,
      linkLabel: "Selbst betriebenes Deployment",
    },
  ],
  detail: {
    title: "Was das Purview-Ende am 12. November 2027 konkret bedeutet",
    paragraphs: [
      "Viele mittelständische und größere Microsoft-Kunden im DACH-Raum nutzten Purview Data Map und Unified Catalog, um On-Premises-SQL-Server, Azure-Datenbanken, Dynamics 365 und Power BI zu inventarisieren, ohne ihre gesamte Datenlandschaft in ein einzelnes Cloud-Lakehouse umzuziehen. Mit der sofortigen Sperre neuer Data-Governance-Konten und dem Support-Ende am 12. November 2027 entsteht unmittelbar vor der EU-AI-Act-Art.-10-Frist (2. Dezember 2027) konkreter Handlungsbedarf.",
      "Microsofts Zielplattform – Microsoft Fabric OneLake – passt gut für reine Microsoft-Cloud-Umgebungen. Für hybride Unternehmensgruppen mit On-Premises-SQL-Server, PostgreSQL, lokalen ERPs (z. B. BMD, Sage, ABAS), Salesforce, HubSpot, dbt/Databricks oder strengen europäischen Souveränitäts- und DSGVO-/EU-Data-Act-Anforderungen bedeutet Fabric jedoch einen tiefen Plattformwechsel.",
      "Classifyre bietet den Fabric-freien Ausstieg ohne Datenmigration: Gruppen bleiben in Entra ID, SQL Server und Power BI laufen weiter, 41 eingebaute Konnektoren plus Custom Python SDK (42 Quelltypen) und 42 PII-Typen aus 10 Rechtsräumen laufen lokal auf der eigenen CPU, und zertifizierte Bitol ODPS v1.1 + ODCS v3.2 Datenprodukte versorgen Power BI, Excel, SQL sowie KI-Assistenten über persönliche MCP-Tokens unter einem revisionssicheren Leseprotokoll.",
    ],
  },
  comparison: {
    title: "Classifyre vs. Microsoft Purview Data Governance & Fabric OneLake",
    asOf: "Stand Dezember 2026 auf Basis der Microsoft-Learn-FAQ zur Einstellung von Purview Data Governance (12. November 2026).",
    columns: {
      aspect: "Kriterium",
      them: "Microsoft Purview Data Governance / Fabric",
      us: "Classifyre",
    },
    architecture: {
      title: "Cloud-Suite-Konsolidierung vs. souveräne Eigenbetriebs-Schicht",
      lede: "Purview Data Governance läuft aus und lenkt Kunden Richtung Microsoft Fabric. Classifyre läuft auf Ihrer eigenen Infrastruktur über Microsoft- und Nicht-Microsoft-Systeme hinweg.",
      them: {
        name: "Microsoft Purview Data Governance → Fabric",
        badge: "Support-Ende 12. Nov. 2027 · Cloud-SaaS-Konsolidierung",
        flow: [
          {
            step: "01 · Auslaufende Data Map & Unified Catalog",
            detail:
              "Neue Purview-Data-Governance-Konten seit Nov. 2026 gesperrt; Support-Ende am 12. Nov. 2027 ohne automatische Migration",
          },
          {
            step: "02 · Konsolidierung in Microsoft Fabric",
            detail:
              "Governance wandert in OneLake und Fabric-Workloads – mit nur teilweiser Parität für externe On-Prem- oder Nicht-Fabric-Quellen",
          },
          {
            step: "03 · Microsoft-zentrierte Durchsetzung",
            detail:
              "Am stärksten integriert, wenn Speicher, Compute und BI geschlossen in Microsoft Fabric & Azure SaaS laufen",
          },
        ],
        takeaway:
          "Passend, wenn Ihre Organisation ihre gesamte Analyse- und Speicherlandschaft in Microsoft Fabric konsolidiert (M365 Purview bleibt für Mail-/SharePoint-DLP bestehen).",
      },
      us: {
        name: "Classifyre",
        badge: "100 % Apache-2.0 · Selbst betrieben · Fabric-frei",
        flow: [
          {
            step: "01 · Bestehende Systeme direkt anbinden",
            detail:
              "SQL Server (Pushdown), PostgreSQL, MySQL, Dynamics 365, Salesforce, dbt/Databricks, Parquet, S3/Azure/GCS & eigene Python-Konnektoren",
          },
          {
            step: "02 · Entra ID + Live-PII & Masken-Untergrenzen",
            detail:
              "Entra-ID-/AD-Gruppensync, 42 PII-Typen auf lokaler CPU, 5 Maskierungsarten, Restricted-Sperren & Fail-Closed-Zeilenfilter",
          },
          {
            step: "03 · Zertifizierte Datenprodukte für BI & MCP",
            detail:
              "Bitol ODPS v1.1 + ODCS v3.2 unter products.<slug>.<port> für Power BI, Excel, SQL & 13 persönliche MCP-Tools",
          },
        ],
        takeaway:
          "Optimal, wenn Sie SQL Server, Entra ID und Power BI neben anderen Systemen ohne Fabric-Migration, ohne SaaS-Lock-in und revisionssicher steuern möchten.",
      },
    },
    scorecard: {
      title: "Funktionsvergleich auf einen Blick",
      lede: "Eine ehrliche Einordnung, wo das Microsoft-Ökosystem stark bleibt und wo Classifyre die passendere Lösung ist.",
      items: [
        {
          dimension:
            "Microsoft 365 Security & Compliance (E-Mail-/SharePoint-DLP, eDiscovery)",
          them: { level: "native", label: "M365 Purview (unberührt)" },
          us: { level: "none", label: "Weiterhin über M365 Purview" },
        },
        {
          dimension:
            "Zukunftssichere Roadmap nach dem 12. Nov. 2027 ohne Fabric-Migration",
          them: { level: "none", label: "Data Gov. endet Nov. 2027" },
          us: { level: "native", label: "100 % Apache-2.0 · kein Sunset" },
        },
        {
          dimension:
            "Quellübergreifende Governance (On-Prem SQL Server, Postgres, CRMs, dbt, Iceberg)",
          them: {
            level: "partial",
            label: "Teilweise Parität außerhalb Fabric",
          },
          us: { level: "native", label: "41 Standard + Python-SDK" },
        },
        {
          dimension:
            "PII-Maskierung & Zeilenfilter zur Abfragezeit über gemischte Quellen",
          them: {
            level: "partial",
            label: "Engine-abhängig / Fabric-gebunden",
          },
          us: { level: "native", label: "Einheitliche Engine bei jedem Lesen" },
        },
        {
          dimension:
            "Offene Datenprodukt-Standards (Linux Foundation / Bitol ODPS v1.1 + ODCS v3.2)",
          them: { level: "none", label: "Proprietäres Fabric-/Purview-Modell" },
          us: {
            level: "native",
            label: "Schema-validierter ZIP-Export/-Import",
          },
        },
        {
          dimension:
            "Native Entra-ID- / Active-Directory- & Power-BI-Anbindung",
          them: { level: "native", label: "Natives Microsoft-Ökosystem" },
          us: { level: "native", label: "Entra-ID-Sync + Power-BI-TLS" },
        },
        {
          dimension:
            "Digitale Souveränität im Eigenbetrieb (On-Prem, Azure-VPC, K8s, OpenShift)",
          them: { level: "none", label: "Nur Microsoft Cloud SaaS" },
          us: {
            level: "native",
            label: "Komplett auf Docker, K8s & OpenShift",
          },
        },
        {
          dimension:
            "Persönlicher MCP-KI-Zugriff (Claude, ChatGPT, Copilot) mit Masken",
          them: { level: "partial", label: "Copilot- / Fabric-gebunden" },
          us: { level: "native", label: "13 MCP-Tools · persönliches Token" },
        },
      ],
    },
    tradeoffs: {
      title: "Stärken und ehrliche Grenzen – auf beiden Seiten",
      lede: "Klare Abgrenzung: Was in Microsoft 365 bleibt und was in eine souveräne Data-Governance-Schicht gehört.",
      themPros: {
        heading: "Wo Microsoft Purview / Fabric stark ist",
        items: [
          "Microsoft 365 Purview Security & Compliance (Vertraulichkeitsbezeichnungen in Office/SharePoint, E-Mail-DLP, Insider Risk, eDiscovery) ist vom Data-Governance-Ende nicht betroffen und bleibt führend im M365-Arbeitsplatz.",
          "Tiefe Ein-Anbieter-Integration für Organisationen, die Compute, Speicher und BI vollständig in Microsoft Fabric OneLake konsolidieren.",
          "Vertraute Abrechnung über bestehende Microsoft Enterprise Agreements in reinen Cloud-Umgebungen.",
        ],
      },
      themCons: {
        heading: "Wo Purview Data Governance / Fabric an Grenzen stößt",
        items: [
          "Microsoft Purview Data Governance (Unified Catalog & Data Map) endet am 12. November 2027; neue Konten sind bereits seit November 2026 gesperrt, und es gibt keine automatische Migration.",
          "Ein Wechsel auf Fabric bedeutet Cloud-SaaS-Bindung und eingeschränkte Parität für On-Premises-SQL-Server, PostgreSQL, Salesforce, dbt, Databricks oder lokale ERPs.",
          "Proprietäres Metadatenmodell ohne native Durchsetzung von Linux Foundation / Bitol ODPS v1.1 + ODCS v3.2 und ohne On-Premises- oder Air-Gapped-Betrieb.",
        ],
      },
      usPros: {
        heading: "Wo Classifyre stark ist",
        items: [
          "100 % Apache-2.0 Open Source, entwickelt in Österreich und selbst betrieben auf Docker, Kubernetes oder OpenShift (inkl. eigener Azure-VPC oder On-Premises) – kein Anbieter-Sunset.",
          "Nativer Entra-ID-/Active-Directory-Gruppensync, SQL-Server-Pushdown, Dynamics-365-Live-SQL und persönliche TLS-Verbindungen für Power BI und Excel – ganz ohne Microsoft Fabric.",
          "42 eingebaute PII-Typen (10 Rechtsräume), 5 join-fähige Maskierungsarten, hart gesperrte Restricted-Spalten, befristete Owner-Freigaben, paralleles v2-Versioning und selbstprüfende Zertifizierung über Live-Abfragen sowie dbt-/Databricks-Gold-Tabellen.",
          "Verlustfreier Export/Import nach Linux Foundation / Bitol ODPS v1.1.0 + ODCS v3.2.0 sowie 13 persönliche MCP-Tools für Claude, ChatGPT, Copilot und Cursor.",
        ],
      },
      usCons: {
        heading: "Ehrliche Grenzen von Classifyre",
        items: [
          "Ersetzt nicht Microsoft 365 Purview für Outlook-E-Mail-DLP, SharePoint-Vertraulichkeitslabels, Endpoint-DLP oder juristisches eDiscovery.",
          "Ausgelegt für interaktive BI-, SQL- und KI-Abfragen (Live-SQL bis 1 Mio. Zeilen/Tabelle), nicht für Multi-Terabyte-Batch-ETL – schwere Pipelines bleiben in SQL Server, dbt, Databricks oder Spark und werden als externe Data Products gesteuert.",
          "Schützt Zugriffe über Classifyre – direkte geteilte Analysten-Logins auf Quelldatenbanken muss die IT produktiv entziehen.",
        ],
      },
    },
    chooseWhen: {
      title: "Entscheidungshilfe nach dem Purview-Data-Governance-Ende",
      them: {
        heading:
          "Wechseln Sie zu Microsoft Fabric (und behalten Sie M365 Purview), wenn …",
        items: [
          "Sie bereits 100 % Ihrer analytischen Daten, Pipelines und BI-Berichte in Microsoft Fabric OneLake konsolidieren.",
          "Ihr Schwerpunkt auf Microsoft-365-Dokumenten-/E-Mail-DLP und SharePoint-Labels liegt (diese bleiben in M365 Purview unberührt).",
          "Multi-Tenant-Microsoft-Cloud-SaaS vollständig zu Ihren Vorgaben für digitale Souveränität und Budget passt.",
        ],
      },
      us: {
        heading: "Wählen Sie Classifyre als Purview-Ausstieg, wenn …",
        items: [
          "Sie hybride SQL-Server-, PostgreSQL-, CRM- (Dynamics 365, Salesforce, HubSpot), dbt-/Databricks- oder ERP-Daten mit Power BI & KI steuern möchten – ohne Fabric-Zwang.",
          "Sie echte PII-Maskierung, Fail-Closed-Zeilenfilter, Datenqualität und Revisionssicherheit (DSGVO, EU AI Act Art. 10, EU Data Act) zur Abfragezeit brauchen.",
          "Sie 100 % Apache-2.0 Open Source auf eigener Infrastruktur mit offenen Linux-Foundation-/Bitol-ODPS-v1.1- + ODCS-v3.2-Verträgen ohne künftige Abkündigungsrisiken wünschen.",
        ],
      },
    },
    rows: [
      {
        aspect: "Lebenszyklus & Abkündigungsrisiko",
        them: "Purview Data Governance (Unified Catalog & Data Map) endet am 12. Nov. 2027; neue Konten seit Nov. 2026 gesperrt; keine Auto-Migration",
        us: "100 % Apache-2.0 Open Source im Eigenbetrieb mit voller Bitol-ODPS-/ODCS-Portabilität",
      },
      {
        aspect: "Microsoft 365 Security & DLP",
        them: "Eigene M365-Purview-Suite (von der Einstellung nicht betroffen)",
        us: "Kein Ersatz – läuft sauber parallel zu M365 Purview für Datenbank-, Lakehouse-, BI- und KI-Governance",
      },
      {
        aspect: "Microsoft-Stack-Integration",
        them: "Tiefe Azure- & Microsoft-Fabric-SaaS-Integration",
        us: "Nativer Entra-ID-/AD-Gruppensync, SQL-Server-Pushdown, Dynamics-365-Live-SQL, Azure Blob/ADLS, Power-BI- & Excel-TLS-Gateway",
      },
      {
        aspect: "Hybride & Nicht-Microsoft-Quellen",
        them: "Teilweise Parität außerhalb von Fabric; Ausrichtung auf OneLake",
        us: "41 eingebaute Konnektoren + Custom Python SDK (42 Quelltypen): Postgres, MySQL, Oracle/ODBC, dbt/Databricks, Iceberg, Delta, Salesforce, HubSpot, lokale ERPs",
      },
      {
        aspect: "Live-Maskierung & Zeilenfilter",
        them: "Metadaten-Katalog; Durchsetzung abhängig von Fabric oder Quell-DB-Policies",
        us: "Einheitliche Laufzeit-Durchsetzung: 5 join-fähige Maskierungsarten, Restricted-Sperren & Fail-Closed-Zeilenfilter",
      },
      {
        aspect: "Offene Data-Product-Standards",
        them: "Proprietäres Purview- / Fabric-Metadatenmodell",
        us: "Natives Linux Foundation / Bitol ODPS v1.1.0 + ODCS v3.2.0 als ZIP-Export & Dry-Run-Import",
      },
      {
        aspect: "KI-Assistenten (MCP) & Audit",
        them: "Microsoft Copilot / Fabric-gebundene Governance",
        us: "13 persönliche MCP-Tools (Claude, ChatGPT, Copilot, Cursor) mit ODPS-v1.1-KI-Kontext & lückenlosem SQL-/MCP-Leseprotokoll",
      },
    ],
    note: "Die Microsoft-Abkündigung betrifft Purview Data Governance (Unified Catalog & Data Map) mit Support-Ende am 12. November 2027; Microsoft 365 Purview Security & Compliance ist nicht betroffen. Prüfen Sie den aktuellen Stand auf Microsoft Learn. Korrekturen gerne an contact@classifyre.com.",
    sources: [
      {
        label:
          "Microsoft Learn: Purview Data Governance Retirement FAQ (12. Nov. 2026)",
        href: "https://learn.microsoft.com/en-us/purview/data-governance-faq",
      },
      {
        label: "Linux Foundation / Bitol: ODPS v1.1.0 & ODCS v3.2.0",
        href: "https://github.com/bitol-io/open-data-product-standard",
      },
      {
        label: "Classifyre: Open-Standard Data Products Überblick",
        href: "/de/data-products/",
      },
      {
        label: "Classifyre: Entra ID, SQL Server & Power BI Doku",
        href: docs.sqlConnections,
      },
    ],
  },
  notDo: {
    title: "Was Classifyre in Ihrem Microsoft-Stack bewusst nicht ersetzt",
    body: "Classifyre ersetzt das auslaufende Purview Data Governance (Unified Catalog und Data Map) für Datenbanken, Lakehouses, CRMs, Power BI und KI-Agenten – nicht Microsoft 365 Purview Security & Compliance. Behalten Sie M365 Purview für Outlook-E-Mail-DLP, SharePoint-Labels, Endpoint-DLP und eDiscovery, während Classifyre Ihre strukturierte und hybride Datenlandschaft steuert.",
  },
  faq: [
    {
      q: "Wird Microsoft Purview vollständig abgeschaltet?",
      a: "Nein – nur Microsoft Purview Data Governance (Unified Catalog und Data Map) wird zum 12. November 2027 eingestellt; neue Konten sind bereits seit November 2026 gesperrt. Microsoft 365 Purview Security & Compliance (Information Protection, DLP, eDiscovery, Insider Risk) bleibt davon unberührt.",
    },
    {
      q: "Können wir Purview Data Governance ablösen, ohne unsere Daten in Microsoft Fabric umzuziehen?",
      a: "Ja. Classifyre verbindet sich direkt vor Ort mit On-Premises- oder Azure-SQL-Servern, PostgreSQL, Dynamics 365, Azure Storage, dbt-/Databricks-Gold-Tabellen und Nicht-Microsoft-Systemen, ohne Daten in Fabric OneLake zu kopieren. Entra-ID-Gruppen synchronisieren direkt, Power BI und Excel verbinden sich per persönlichem TLS-Zugang.",
    },
    {
      q: "Läuft Classifyre in unserem eigenen Azure-Tenant oder im eigenen Rechenzentrum?",
      a: "Ja. Classifyre ist zu 100 % Apache-2.0 und startet per Docker zur lokalen Evaluierung sowie per Helm-Chart auf Kubernetes (inkl. AKS) und OpenShift. Scans, Masken, Datenprodukte und Audit-Protokolle bleiben vollständig in Ihrer eigenen Infrastruktur.",
    },
    {
      q: "Wie schützt uns Classifyre vor einer künftigen Hersteller-Abkündigung?",
      a: "Zweifach: Die gesamte Plattform steht zu 100 % unter Apache-2.0 im offenen Quellcode (kein geschlossenes SaaS), und jedes Datenprodukt samt Port-Verträgen lässt sich jederzeit als schema-geprüftes Linux-Foundation-/Bitol-ODPS-v1.1.0- + ODCS-v3.2.0-Paket exportieren.",
    },
  ],
  related: [
    "data-access-governance",
    "unity-catalog-alternative",
    "datahub-openmetadata-comparison",
  ],
};

export const deTopics: Record<TopicId, TopicCopy> = {
  "data-access-governance": accessGovernance,
  "automated-data-governance": automatedGovernance,
  "microsoft-purview-alternative": purview,
  "immuta-alternative": immuta,
  "unity-catalog-alternative": unity,
  "datahub-openmetadata-comparison": datahubOpenmetadata,
  "delta-sharing-alternative": deltaSharing,
  "salesforce-data-governance": salesforce,
  "crm-data-governance": crm,
};
