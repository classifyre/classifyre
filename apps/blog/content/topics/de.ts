import { docs } from "@/lib/site";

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
  demoCaption: "Verzeichnisgruppen auf Freigaben abgebildet: Regionen sehen eigene Zeilen, Finanzen erhalten befristeten Klartext.",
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
      title: "Lückenloses Audit-Protokoll",
      body: "Jeder Lesezugriff protokolliert Person, Tabelle oder Datenprodukt, Zeitpunkt und Kanal: SQL-Editor, Export, Power BI, Excel, ODBC oder KI-Agent über MCP.",
      href: docs.whoMayQuery,
      linkLabel: "Wer was abfragen darf",
    },
  ],
  detail: {
    title: "Die Lücke zwischen Dokument und produktiver Datenbank schließen",
    paragraphs: [
      "Fast jede Organisation besitzt ein dokumentiertes Rollen- und Rechtekonzept. In der Praxis liegen die Daten jedoch verteilt über relationale Datenbanken, Iceberg- und Delta-Lakehouses sowie Dateiablagen – jedes System mit eigenen Logins. Zugriff wird per Ticket und CSV-Export gelöst, und im Audit lässt sich kaum belegen, wer welche Daten gelesen hat.",
      "Classifyre schließt diese Lücke ohne Systemwechsel. Gruppen bleiben in Ihrem Verzeichnisdienst, Detektoren klassifizieren sensible und fachspezifische Spalten direkt an der Quelle, und jede Abfrage in Power BI, Excel, SQL oder über ein geteiltes Delta-Datenprodukt durchläuft dieselben Zeilenfilter, Masken und Protokolle.",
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
    "crm-data-governance",
    "immuta-alternative",
    "unity-catalog-alternative",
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
  demoCaption: "Classifyre klassifiziert Spalten direkt an der Quelle und wendet Zeilenfilter sowie mehrstufige Masken pro Gruppe an.",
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
      body: "Alle Funktionen in Classifyre – SSO, Rollen, Zeilenfilter, dynamische Maskierung, SQL/BI-Gateway, Datenanfragen, Datenprodukte und Audit-Log – sind Apache-2.0 ohne Nutzerlizenzen. Immuta erfordert einen kommerziellen Lizenzvertrag.",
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
    title: "Der Kern-Trade-off: Nativer Cloud-Pushdown vs. universelle Open-Source-Schicht",
    paragraphs: [
      "Die Wahl zwischen Immuta und Classifyre hängt vor allem davon ab, wo Ihre Daten liegen und wie Teams darauf zugreifen. Immutas größte Stärke ist die tiefe native Integration in große Cloud-Datenplattformen: Wenn 95 % Ihrer Analyse-Workloads in Snowflake und Databricks laufen und Data Scientists dort direkt Spark- oder SQL-Jobs ausführen, erzwingt Immutas Pushdown Richtlinien ohne zusätzlichen Abfrage-Hop.",
      "Classifyre ist für die Realität gebaut, die die meisten europäischen und internationalen Unternehmen sowie Behörden vorfinden: Daten verteilt über On-Premises-Datenbanken (PostgreSQL, MySQL, Oracle/SQL Server via ODBC), S3-/Azure-/GCS-Buckets mit Parquet, Iceberg und Delta, Databricks sowie Wikis und Dateien – oft verbunden mit strengen Anforderungen an Datensouveränität, Kubernetes/OpenShift und Open-Source-Beschaffung.",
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
          { step: "01 · Richtlinien-Design", detail: "Zentrale ABAC/RBAC-Richtlinien in Immuta SaaS oder Self-Managed Control Plane" },
          { step: "02 · Native Übersetzung", detail: "Richtlinien werden in Snowflake, Databricks, Redshift oder BigQuery ausgespielt" },
          { step: "03 · Warehouse-Ausführung", detail: "Nutzer fragen direkt das Cloud-Warehouse ab; dieses wendet Masken & Filter an" },
        ],
        takeaway: "Optimal, wenn Workloads nativ innerhalb unterstützter Cloud-Warehouses (Snowflake, Databricks) ohne zusätzlichen Hop laufen.",
      },
      us: {
        name: "Classifyre",
        badge: "Quellübergreifende Governance-Schicht · Apache-2.0",
        flow: [
          { step: "01 · Verbinden & klassifizieren", detail: "Liest 40+ On-Prem-DBs, Iceberg/Delta/Parquet-Lakes, Buckets und eigene Quellen direkt an der Quelle" },
          { step: "02 · Gruppenrechte & Masken", detail: "Verzeichnisgruppen (Entra ID, AD, Okta) steuern Zeilenfilter, Spaltenmasken und Datenprodukte" },
          { step: "03 · Kontrollierte Nutzung", detail: "Abfragen über SQL, Power BI, Excel, ODBC, MCP oder Delta-Datenprodukte – jeder Zugriff protokolliert" },
        ],
        takeaway: "Optimal bei heterogenen On-Prem- und Cloud-Quellen, Open-Source-/Souveränitätsanforderungen sowie einheitlicher BI- und Datenprodukt-Governance.",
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
          dimension: "Nativer Policy-Pushdown in Snowflake- / Databricks-Compute",
          them: { level: "native", label: "Nativer Pushdown" },
          us: { level: "none", label: "Nur über Classifyre-Zugriff" },
        },
        {
          dimension: "Heterogene & On-Prem-Quellen (Postgres, MySQL, ODBC, Iceberg, Dateien)",
          them: { level: "partial", label: "Fokus Cloud-Warehouses" },
          us: { level: "native", label: "40+ & eigene Konnektoren" },
        },
        {
          dimension: "Dynamische Spaltenmaskierung & Zeilenfilter",
          them: { level: "native", label: "Ausgereiftes ABAC & Masking" },
          us: { level: "native", label: "5 Maskenarten + Zeilenfilter" },
        },
        {
          dimension: "Standard- + eigene KI/ML/Regex/Python-Detektoren (Tabellen & Dokumente)",
          them: { level: "supported", label: "Cloud-Plattform-Discovery" },
          us: { level: "native", label: "PII, Secrets, lokale KI & LLM" },
        },
        {
          dimension: "Power-BI-, Excel- & ODBC-Gateway ohne geteilte Passwörter",
          them: { level: "partial", label: "Über das jeweilige Warehouse" },
          us: { level: "native", label: "Persönlicher TLS-Endpunkt" },
        },
        {
          dimension: "Datenanfragen in Alltagssprache & geteilte Datenprodukte",
          them: { level: "supported", label: "Marketplace / Zugriffs-Workflows" },
          us: { level: "native", label: "Anfragen + Live- & Delta-Shares" },
        },
        {
          dimension: "Air-Gapped, On-Premises & OpenShift / Kubernetes Eigenbetrieb",
          them: { level: "partial", label: "SaaS-Fokus, Enterprise Self-Managed" },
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
      { aspect: "Lizenz", them: "Kommerziell proprietär", us: "Apache-2.0 Open Source (alle Funktionen enthalten)" },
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
        us: "Datenanfragen in Alltagssprache, Owner-Freigabe und Live- oder Delta-Datenprodukte mit vererbter Masken-Untergrenze",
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
    title: "Was Classifyre nicht tut – und wie Umgehung im Betrieb verhindert wird",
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
  related: ["data-access-governance", "unity-catalog-alternative"],
};

const unity: TopicCopy = {
  id: "unity-catalog-alternative",
  name: "Classifyre vs. Unity Catalog",
  metaTitle: "Classifyre vs. Unity Catalog: Ehrlicher Governance-Vergleich (2026)",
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
  demoCaption: "Eine Databricks-Delta-Tabelle live verknüpft mit einer On-Premises PostgreSQL-Datenbank unter einheitlichen Masken.",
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
    columns: { aspect: "Kriterium", them: "Unity Catalog (Databricks)", us: "Classifyre" },
    architecture: {
      title: "Wie beide Schichten in Ihrer Architektur sitzen",
      lede: "Unity Catalog ist der native Metastore und Sicherheitskern in Databricks. Classifyre ist eine unabhängige, selbst betriebene Governance-Schicht über Datenbanken, Lakehouses und BI-Werkzeuge.",
      them: {
        name: "Unity Catalog",
        badge: "Databricks-nativer Metastore · Cloud + OSS-Server",
        flow: [
          { step: "01 · Metastore & Katalog", detail: "Kataloge, Schemata, Tabellen, Volumes und KI/ML-Modelle zentral in Unity Catalog registriert" },
          { step: "02 · SQL-Funktionen & ABAC", detail: "Grants, SQL-Zeilenfilter-UDFs, Spaltenmasken-Funktionen oder Tag-basierte Policies" },
          { step: "03 · Databricks Compute", detail: "Nativ durchgesetzt in Spark-Clustern, Databricks-Notebooks, SQL Warehouses und Delta Sharing" },
        ],
        takeaway: "Optimal, wenn Daten, Pipelines, Notebooks und ML-Workloads überwiegend im Databricks Lakehouse leben.",
      },
      us: {
        name: "Classifyre",
        badge: "Herstellerunabhängige Governance · Apache-2.0",
        flow: [
          { step: "01 · 40+ & eigene Quellen", detail: "Verbindet Postgres, MySQL, ODBC, Iceberg, Databricks Delta, Parquet-Buckets, Wikis und Fachsysteme direkt" },
          { step: "02 · Detektoren & Gruppenregeln", detail: "Automatische PII-/Secret- & eigene KI-/Regex-Klassifizierung steuert 5 Maskenarten und Zeilenfilter" },
          { step: "03 · SQL, BI & Datenprodukte", detail: "Persönliche Power-BI-, Excel-, ODBC- und SQL-Verbindungen plus Datenanfragen & Delta-Datenprodukte" },
        ],
        takeaway: "Optimal, wenn Ihre Landschaft über Databricks hinausgeht, On-Premises-/OpenShift-/Kubernetes-Souveränität verlangt oder vollständig Open Source sein soll.",
      },
    },
    scorecard: {
      title: "Funktionsvergleich auf einen Blick",
      lede: "Eine ehrliche Einordnung, wo Unity Catalog überlegen ist und wo Classifyre besser passt.",
      items: [
        {
          dimension: "Native Databricks-Notebooks, Spark-ETL & ML-Modell-Governance",
          them: { level: "native", label: "Tief integriert" },
          us: { level: "none", label: "Außerhalb von Classifyre" },
        },
        {
          dimension: "Quellübergreifende Governance (On-Prem-DBs, ODBC, Iceberg, Dateien, SaaS)",
          them: { level: "partial", label: "Via Lakehouse Federation" },
          us: { level: "native", label: "40+ & eigene Konnektoren" },
        },
        {
          dimension: "Vollständiges Open Source (UI, Masking, SSO, Audit, Lineage)",
          them: { level: "partial", label: "OSS-Server ist Teilmenge" },
          us: { level: "native", label: "100 % Apache-2.0" },
        },
        {
          dimension: "Spaltenmaskierung ohne Code (schwärzen, letzte 4, Hash, leer, verborgen)",
          them: { level: "supported", label: "SQL-UDFs / Tag-ABAC" },
          us: { level: "native", label: "Klassifizierungsbasiert im UI" },
        },
        {
          dimension: "Standard- + eigene KI/ML/Regex/Python-Detektoren (Tabellen & Dokumente)",
          them: { level: "supported", label: "Databricks-Tabellenklassifizierung" },
          us: { level: "native", label: "PII, Secrets, lokale KI & LLM" },
        },
        {
          dimension: "Power-BI-, Excel- & ODBC-Zugriff ohne Cloud-Warehouse-Kosten",
          them: { level: "supported", label: "Über Databricks SQL Warehouse" },
          us: { level: "native", label: "Integriertes TLS-Postgres-Gateway" },
        },
        {
          dimension: "Datenanfragen & verwaltete Datenprodukte",
          them: { level: "native", label: "Zugriffsanfragen & Delta Sharing" },
          us: { level: "native", label: "Anfragen & Live-/Delta-Shares" },
        },
        {
          dimension: "On-Premises, Air-Gapped & Kubernetes / OpenShift Eigenbetrieb",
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
    title: "Was Classifyre nicht tut – und wie hybride Durchsetzung funktioniert",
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
  related: ["data-access-governance", "immuta-alternative"],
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
      title: "Datensatz aus einer gesperrten Tabelle anfragen",
      body: "Im Demo-Workspace kann ein Vertriebler der Region West die Supportfälle nicht öffnen, sieht aber, welche Spalten es gibt. Er wählt die benötigten Spalten aus, verknüpft sie mit Accounts und schickt die Anfrage an ein Datenteam. Dieses veröffentlicht einen Datensatz mit 51 Fällen aus der Region West. Angefragt war auch der Falltext. Darin hatte Classifyre aber AWS-Schlüssel gefunden, deshalb verbirgt der Datensatz diese Spalte.",
      href: docs.dataRequests,
      linkLabel: "Datenanfragen",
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

export const deTopics: Record<TopicId, TopicCopy> = {
  "data-access-governance": accessGovernance,
  "immuta-alternative": immuta,
  "unity-catalog-alternative": unity,
  "salesforce-data-governance": salesforce,
  "crm-data-governance": crm,
};
