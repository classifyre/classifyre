import type { LandingCopy } from "./landing";

import { docs, routes } from "@site/src/lib/site";

/**
 * German landing-page copy, type-checked against `LandingCopy`.
 *
 * Idiomatic B2B German (Sie-Form) for C-Level, Data Leaders, CISOs, and DPOs
 * across Austria, Germany, Switzerland, and Europe.
 */

const deDemo = {
  marker: "Vorfallbearbeitung",
  title: "Wenn sensible Daten abfließen, klären Sie es an einem Ort.",
  tabs: {
    caseBoard: "Fall 042",
    queue: "Befund-Liste",
    autopilot: "Autopilot-Log",
  },
  caseBoard: {
    label: "Zusammengeführter Vorfall",
    figcaption:
      "Eine klassifizierte Datei per E-Mail nach außen gesendet: Absender identifiziert, Original per Fingerabdruck bestätigt, jeder Nachweis verknüpft.",
    exhibits: [
      {
        tag: "EML",
        text: "Externe E-Mail mit Headern, Empfänger und Zeitstempel",
      },
      {
        tag: "ID",
        text: "Absender über das Unternehmensverzeichnis aufgelöst",
      },
      {
        tag: "CLASS",
        text: "Interne Klassifizierungsmarkierung im Anhang erkannt",
      },
      {
        tag: "DUP",
        text: "Internes Original per deterministischem Fingerabdruck bestätigt",
      },
    ],
  },
  queue: {
    label: "Priorisierte Befunde mit Begründung",
    columns: {
      finding: "Befund",
      where: "Fundort",
      score: "Score",
      reason: "Begründung",
    },
    rows: [
      {
        finding: "Zugriffsschlüssel im Build-Log",
        where: "gitlab-ci / build.log",
        score: "0.94",
        reason:
          "Verifiziertes Schlüsselmuster in einem freigegebenen Log, zweimal in einer Woche.",
      },
      {
        finding: "Kundenliste extern versendet",
        where: "mail-gateway / EML",
        score: "0.87",
        reason:
          "421 Kundendatensätze im Anhang an eine private E-Mail-Adresse.",
      },
      {
        finding: "Abweichende Kopie eines Lieferantenvertrags",
        where: "sharepoint / einkauf",
        score: "0.71",
        reason:
          "Nahezu identische Kopie des unterzeichneten Originals mit geänderter Klausel 7.",
      },
      {
        finding: "Gehaltstabelle in privater Ablage",
        where: "drive / privat",
        score: "0.68",
        reason:
          "Gehaltsspalten und Mitarbeitenden-IDs außerhalb des HR-Bereichs.",
      },
      {
        finding: "Abweichung im Firmenregister",
        where: "firmenbuch / öffentlich",
        score: "0.52",
        reason: "Aktiver Lieferant ohne aktuelle Jahresabschlüsse im Register.",
      },
    ],
    footnote:
      "Jeder Befund enthält einen Relevanz-Score von 0 bis 1 und eine klare Begründung für die Priorisierung.",
  },
  autopilot: {
    label: "Automatisierte Vorprüfung zwischen Scans",
    rows: [
      {
        time: "02:14",
        agent: "Anfrage",
        text: "3 neue Befunde der Dauerabfrage „PII verlässt die Organisation“ zugeordnet.",
      },
      {
        time: "02:15",
        agent: "Fall",
        text: "Fall 042 eröffnet, zwei Hypothesen entworfen und 4 Belege verknüpft.",
      },
      {
        time: "02:16",
        agent: "Konfiguration",
        text: "Keine Treffer auf mail-gateway in drei Läufen; breiteres Sampling vorgeschlagen.",
      },
      {
        time: "02:17",
        agent: "Detektor",
        text: "Regel für Klassifizierungsmarkierungen entworfen; Testlauf fand 12 Dokumente.",
      },
      {
        time: "02:18",
        agent: "Prüfung",
        text: "Notizen konsolidiert und Vorschläge zur menschlichen Freigabe bereitgestellt.",
      },
    ],
    footnote:
      "Im Observe-only-Modus bleibt jeder automatisierte Schritt ein Vorschlag. Jede Aktion wird nachvollziehbar protokolliert.",
  },
  cta: "Live-Demo ansehen",
} as const;

const de: LandingCopy = {
  hero: {
    chips: ["Souveräne Data-Governance-Plattform · Entwickelt in Österreich"],
    titleA: "Erkennen. Steuern.",
    titleBLead: "Sicher",
    titleBHighlight: "nutzen.",
    lede: "Datenqualität und revisionssichere, selbstprüfende Datenprodukte auf Ihren eigenen Servern: Classifyre verbindet sich direkt mit Ihren Datenbanken, CRMs, Lakehouses und dbt-/Databricks-Gold-Tabellen und setzt Linux Foundation / Bitol ODPS v1.1 & ODCS v3.2 live für Power BI, Excel, SQL und KI-Agenten via MCP durch – DSGVO-, EU-AI-Act- und EU-Data-Act-konform, ohne Microsoft-Fabric-Zwang.",
    longer: "Die längere Antwort",
    ctaPrimary: "Open Source einsetzen",
    ctaSecondary: "Frage stellen",
    ctaShowcase: "Live-Demo ansehen",
    proofBar: [
      { label: "Lizenz", value: "100 % Open Source (Apache-2.0)" },
      { label: "Infrastruktur", value: "Docker, Kubernetes & OpenShift" },
      {
        label: "Datenlandschaft",
        value: "41 Konnektoren + Python-SDK · Kopiefrei",
      },
      { label: "Aus Österreich", value: "Digitale Souveränität · LF / Bitol" },
    ],
  },

  opening: {
    what: "Open-Source-Data-Governance.",
    where: "Auf Ihren eigenen Servern.",
    find: {
      head: "Erkennen.",
      say: "Personenbezogene Daten und Secrets, gefunden in den Systemen, in denen sie liegen.",
      label: "Einige der Systeme, die Classifyre scannt",
      flags: { iban: "IBAN", email: "E-Mail", secret: "API-Key" },
    },
    govern: {
      head: "Steuern.",
      say: "Verantwortliche, Verträge und Masken, verpackt in Data Products.",
      tinAlt:
        "Eine Dose mit dem Etikett Kunden, mit verantwortlicher Person, Vertrag und Siegel",
      fyreAlt: "Mr. Fyre, der Ermittler von Classifyre, bewacht die Dose",
    },
    use: {
      head: "Sicher nutzen.",
      say: "SQL, BI-Tools und KI-Agenten. Alle sehen nur ihren Teil.",
      label: "Auswählen, wer die Kunden liest",
      columns: ["Name", "IBAN", "Umsatz"],
      readers: {
        analyst: {
          tool: "Power BI",
          who: "Lena, Analyse",
          ask: "Top-Kunden",
          log: "Protokolliert: Lena liest Kunden in Power BI.",
        },
        finance: {
          tool: "SQL",
          who: "Tom, Finanz",
          ask: "SELECT name, iban, umsatz\nFROM products.vertrieb.kunden;",
          log: "Protokolliert: Tom liest Kunden mit SQL.",
        },
        agent: {
          tool: "KI über MCP",
          who: "Claude, für Lena",
          ask: "Wer sind unsere drei größten Kunden?",
          log: "Protokolliert: Claude liest Kunden für Lena.",
        },
      },
    },
  },

  sheet: {
    readAs: "Ansicht als",
    personas: {
      analyst: "Analystin · Region Graz",
      steward: "Finance Steward",
      admin: "Plattform-Admin",
    },
    notes: {
      analyst:
        "Zeilenfilter beschränkt das Ergebnis auf Graz. Personenbezogene Spalten sind in der Abfrage maskiert, die Token-Spalte ist ausgeblendet.",
      steward:
        "Zeitlich begrenzte Klartext-Freigabe bis 30. Juni. Jeder Tabellenlesezugriff per SQL wird protokolliert.",
      admin:
        "Voller Infrastrukturzugriff auf alle Zeilen – personenbezogene Werte bleiben standardmäßig maskiert.",
    },
    rowFilter: "Zeilenfilter · city = 'Graz'",
    hidden: "1 Spalte ausgeblendet",
    tags: {
      name: "Person · 0,97",
      iban: "IBAN · 0,99",
      email: "E-Mail · 0,98",
      token: "Secret · 0,96",
    },
    masks: {
      redact: "geschwärzt",
      partial: "letzte vier",
      hash: "gehasht",
      hidden: "ausgeblendet",
    },
    replay: "Wiederholen",
  },

  path: {
    label: "Durchgängige Data Governance mit Classifyre",
    steps: [
      {
        verb: "Verbinden",
        examples: [
          "40+ Quellen · Ohne Migration",
          "PostgreSQL · CRM · Lakehouse",
          "dbt · Databricks · Spark",
          "Eigene Konnektoren",
        ],
      },
      {
        verb: "Erkennen",
        examples: [
          "PII, Secrets & Lineage",
          "Spalten-Lineage",
          "Regex & Python-Regeln",
          "Lokale KI & LLMs",
        ],
      },
      {
        verb: "Steuern",
        examples: [
          "Verträge, Owner & Zeilenregeln",
          "Entra ID & AD-Gruppen",
          "Befristete Owner-Freigabe",
          "ODCS v3.2 Qualitätsregeln",
        ],
      },
      {
        verb: "Schützen",
        examples: [
          "Unabschwächbare Masken",
          "Hart gesperrte Felder",
          "Gehashte Joins · IBAN-Maske",
          "Datenschutz ohne Lücken",
        ],
      },
      {
        verb: "Bündeln",
        examples: [
          "Versionierte Data Products",
          "Live-Abfragen oder dbt / Databricks",
          "Sich selbst prüfendes Zertifikat",
          "Bitol ODPS v1.1 + ODCS v3.2",
        ],
      },
      {
        verb: "Nutzen",
        examples: [
          "Power BI · SQL · MCP-KI",
          "Excel- & ODBC-Livezugriff",
          "Claude, ChatGPT & Copilot",
          "Jeder SQL-Zugriff protokolliert",
        ],
      },
    ],
  },

  mascots: {
    questioning: "Classifyre-Diagramm zu Datenabfluss",
    lookingAround: "Classifyre-Übersichtsgrafik",
    lookingAtYou: "Classifyre-Governance-Grafik",
    hiddenGem: "Classifyre-Datenerkennung",
  },

  install: {
    marker: "Selbst betriebenes Deployment",
    title: "Mit Docker testen. Auf Kubernetes oder OpenShift betreiben.",
    lede: "Prüfen Sie den offenen Quellcode, testen Sie lokal mit echten Daten in wenigen Minuten und betreiben Sie exakt denselben Kern im Cluster – ohne versteckte Enterprise-Schranken.",
    dockerLabel: "All-in-One-Container · ohne Registrierung",
    dockerTitle: "Lokale Evaluierung mit Docker",
    dockerHint: {
      beforeHost: "Anschließend ",
      host: "localhost:3000",
      afterHost: " öffnen und mit ",
      credentials: "classifyre / classifyre",
      afterCredentials:
        " anmelden (temporäres Passwort – beim ersten Anmelden vergeben Sie ein eigenes).",
    },
    dockerCta: "Installationsleitfaden",
    helmLabel: "Helm-Chart · Kubernetes & OpenShift",
    helmTitle: "Skalierbar auf Ihrem Cluster",
    helmCopy:
      "Zustandslose Scan- und Abfrage-Worker skalieren zwischen Läufen auf null und wachsen mit Ihrer Datenlandschaft. Betrieb On-Premises, in Ihrer Private Cloud oder auf AWS, Azure und GCP.",
    helmCtaDocs: "Kubernetes-Doku",
    helmCtaOpenshift: "OpenShift-Doku",
    helmCtaRepo: "Helm-Chart auf GitHub",
  },

  tension: {
    marker: "Warum Classifyre",
    title: "Datenblockade beenden – ohne CSV-Leaks oder Anbieter-Abhängigkeit.",
    lede: "Wenn sensible Daten über sechs oder mehr Datenbanken und Dateiablagen verteilt liegen, steht die IT vor einer schlechten Wahl: BI und KI-Agenten monatelang blockieren oder unkontrollierte CSV-Exporte und geteilte Passwörter ausgeben. Classifyre kommt zu Ihren Daten – damit Teams live in Power BI, Excel, SQL und per MCP unter einer offenen Maskierungs- und Audit-Schicht arbeiten.",
    diagram: {
      leftLabel: "Ihre bestehenden Systeme",
      leftSources: [
        "PostgreSQL · MySQL · CRM",
        "Iceberg · Delta · Parquet",
        "dbt · Databricks · Spark",
        "S3 · Azure · GCS · Eigene",
      ],
      iamLabel: "Ihr bestehendes IAM",
      iamSystems: "Entra ID · Active Directory · Okta · OIDC / SAML",
      centerTitle: "Classifyre Governance-Schicht",
      centerSub: "Open Source · Selbst betrieben · Direkt an der Quelle",
      centerPillars: [
        "PII, Secrets & Spalten-Lineage",
        "Gruppenrechte, Owner & Zeilenregeln",
        "Strikte Masken & gesperrte Felder",
        "Zertifizierte Data Products (ODPS / ODCS)",
      ],
      rightLabel: "Kontrollierte Nutzung",
      rightTools: [
        "Power BI & Tableau",
        "Excel, psql & ODBC / JDBC",
        "KI-Agenten via MCP",
        "Gesteuertes SQL & Katalog",
      ],
    },
    notes: [
      {
        label: "01 · Keine Migration",
        title: "ETL, IAM und Speicher bleiben bestehen",
        body: "Classifyre liest Datenbanken, Iceberg- und Delta-Tabellen, dbt-/Databricks-Ergebnisse sowie Dateispeicher direkt an der Quelle. Gruppen bleiben in Entra ID, Active Directory oder Okta, und Ihre bestehenden Pipelines laufen unverändert weiter.",
      },
      {
        label: "02 · Mehrstufige Kontrolle",
        title: "Jede Gruppe sieht genau das Richtige",
        body: "Regionale Teams sehen nur ihre eigenen Zeilen mit maskierten Personendaten, Finance Stewards erhalten befristeten Klartext, und Plattform-Admins verwalten die Infrastruktur ohne Einblick in Kundendaten.",
      },
      {
        label: "03 · Kontrollierter Self-Service",
        title: "Schluss mit unkontrollierten Exporten",
        body: "Ersetzen Sie CSV-Dateien und geteilte Service-Passwörter durch persönliche, widerrufbare SQL-, Power-BI- und Excel-Verbindungen sowie einen kuratierten Data-Products-Katalog, aus dem Teams und KI-Agenten zertifizierte, versionierte Daten nach einheitlichen Regeln beziehen.",
      },
      {
        label: "04 · Revisionssicher",
        title: "Belastbare Nachweise für Audit & Datenschutz",
        body: "Jeder Tabellenlesezugriff per SQL, Export, jede Freigabe und jede Data-Product-Genehmigung wird mit Person und Werkzeug protokolliert – jederzeit abrufbar für Revision und Datenschutzbeauftragte.",
      },
    ],
    kicker:
      "Die transparente Open-Source-Alternative zu proprietären Data-Governance-Systemen: prüfbarer Quellcode, Betrieb auf Ihrer eigenen Infrastruktur und keine Lizenzkosten pro Nutzer.",
    figureCaption:
      "Classifyre verbindet Ihre bestehende Datenlandschaft mit den Werkzeugen, die Ihre Teams bereits nutzen.",
    nodes: ["CRM", "HR", "BUCKET", "WIKI", "LAKE", "BI"],
  },

  journey: {
    marker: "Durchgängige Plattform",
    tape: "Integriert 40+ Systeme direkt an der Quelle · keine Datenkopien",
    tapeLink: "Unterstützte Quellen ansehen",
    title: "Von der Rohquelle bis zu durchgesetzten Data Products.",
    lede: "Sechs nahtlos verbundene Bausteine für den gesamten Governance-Lebenszyklus – von der Erkennung und strikten Maskierung bis zu zertifizierten Data Products für Power BI, SQL und MCP-KI-Agenten.",
    stages: [
      {
        id: "discover",
        step: "Verbinden & erkennen",
        title:
          "Bekannte oder eigene Quellen verbinden und gezielt klassifizieren",
        body: [
          "Verbinden Sie 41 eingebaute Quellsysteme – relationale Datenbanken, Iceberg, Delta, Parquet, dbt-/Databricks-Gold-Tabellen, CRMs, Object Storage, Wikis und Kollaborationstools – oder eigene Python-Konnektoren für lokale ERPs und Fachsysteme (42 Quelltypen gesamt). Alle Daten werden direkt an der Quelle gelesen.",
          "Starten Sie mit fertigen Paketen für 42 Arten personenbezogener Daten aus 10 Rechtsräumen (inkl. AT/DE/CH und EU) sowie Secrets und ergänzen Sie fachspezifische Detektoren: von Regex- und Python-Regeln über schlanke lokale CPU-KI-Modelle (Zero-Shot-Extraktion, Text- und Bildklassifikation) bis zu Entscheidungsmodellen und privaten LLMs.",
        ],
        facts: [
          "41 Standardquellen + Custom Python SDK",
          "42 PII-Typen (10 Länder), Secrets & Lineage",
          "Regex, Python, lokale CPU-KI & LLMs",
          "Score und Begründung bei jedem Fund",
        ],
        href: docs.detectors,
        linkLabel: "Detektoren ansehen",
        media: "discover",
        caption:
          "Quellen direkt an der Quelle gescannt; personenbezogene Daten und Geschäftssignale begründet gewichtet.",
      },
      {
        id: "access",
        step: "Berechtigen & organisieren",
        title: "Zugriffssteuerung entlang Ihrer Organisationsstruktur",
        body: [
          "Binden Sie Ihren bestehenden Verzeichnisdienst an (Entra ID, Active Directory, Okta oder OIDC/SAML). Freigaben gelten immer für Gruppen – auf Workspaces, Quellen, Tabellen oder Data Products. Wechselt jemand die Abteilung, passt sich der Zugriff bei der nächsten Anmeldung automatisch an.",
          "Benennen Sie Data Owner und Stewards, befristen Sie temporäre Freigaben und lassen Sie Zugriffs- sowie Data-Product-Freigaben direkt durch die fachlich Verantwortlichen entscheiden. Sichere maskierte Nutzungen können regelbasiert automatisch freigegeben werden, während Klartext- und Restricted-Ausnahmen beim Data Owner bleiben. Admins lesen standardmäßig keinen Klartext.",
        ],
        facts: [
          "Synchronisation mit Entra ID, AD & Okta",
          "Gruppenfreigaben mit Ablaufdatum",
          "Zeilenfilter pro Gruppe",
          "Auto-Freigabe für sichere maskierte Nutzung",
        ],
        href: docs.whoMayQuery,
        linkLabel: "So funktioniert die Zugriffssteuerung",
        media: "access",
        caption:
          "Verzeichnisgruppen auf Freigaben abgebildet: Bezirke sehen eigene Zeilen, Finanzen erhalten befristeten Klartext.",
      },
      {
        id: "mask",
        step: "Schützen & maskieren",
        title:
          "Unabschwächbare Masken, Zeilenregeln und hart gesperrte Restricted-Felder",
        body: [
          "Schützen Sie Daten von einzelnen Spalten bis auf Zeilenebene: vollständig geschwärzt, letzte vier Stellen (etwa bei IBANs), deterministisch gehasht zur DSGVO-Pseudonymisierung (damit Joins und Auswertungen weiter funktionieren), geleert, ausgeblendet oder als Restricted hart gesperrt.",
          "Masken greifen direkt in der Abfrage-Engine, und Restricted-Spalten werden in SELECT, WHERE, JOIN, GROUP BY und der Lineage vollständig blockiert. Alle Regeln reisen automatisch als unabschwächbare Untergrenze auf nachgelagerte Data Products mit.",
        ],
        facts: [
          "Geschwärzt · letzte vier · gehasht · leer · verborgen",
          "Hart gesperrte Restricted-Felder inkl. Lineage",
          "Unabschwächbare Untergrenze in Data Products",
          "DSGVO-Pseudonymisierung, join-fähig",
        ],
        href: docs.masking,
        linkLabel: "So funktioniert die Maskierung",
        media: "readers",
        caption: "",
      },
      {
        id: "share",
        step: "Gesteuerte Data Products",
        title:
          "Live-Abfragen oder externe Pipeline-Tabellen als zertifizierte Data Products bereitstellen",
        body: [
          "Erstellen Sie revisionssichere, selbstprüfende Datenprodukte an einem Ort – ohne Ticket-Stau und ohne bestehende Pipelines neu zu schreiben. Verbinden Sie bis zu 8 Systeme live auf dem visuellen ER-/Vertrags-Canvas (inkl. In-App-KI-Assistent) oder binden Sie fertige Gold-Tabellen aus dbt, Databricks, Spark oder Airflow mit expliziter Spaltenwahl und automatischer 5-Hop-Spalten-Lineage an.",
          "Quelltabellen-Owner sehen exakt Spalten, Masken-Untergrenze und Zielgruppe, bevor sie befristet freigeben (oder sichere maskierte Fälle per Approve-by-Exception delegieren). Breaking Changes laufen als v2 parallel bis zur Umschaltung, und jedes Datenprodukt exportiert als Linux Foundation / Bitol ODPS v1.1.0 + ODCS v3.2.0 mit KI-Kontext.",
        ],
        facts: [
          "Revisionssichere, selbstprüfende Datenprodukte",
          "Live-Abfragen & Tabellen aus dbt / Databricks / Spark",
          "Befristete Owner-Freigabe & sicheres v2-Versioning",
          "Linux Foundation / Bitol ODPS v1.1 + ODCS v3.2",
        ],
        href: `/de${routes.dataProducts}/`,
        linkLabel: "Data Products entdecken",
        secondaryHref: docs.dataProducts,
        secondaryLinkLabel: "Zur Data-Products-Doku",
        media: "share",
        caption:
          "Live-Abfragen am visuellen Canvas erstellen oder externe dbt-/Databricks-Gold-Tabellen anbinden – beides erbt Masken, Owner-Freigaben und eine einheitliche Adresse products.<slug>.<port>.",
      },
      {
        id: "bi",
        step: "Überall nutzen",
        title: "Power BI, Excel, SQL & KI-Agenten – gesteuert an einer Stelle",
        body: [
          "Fachabteilungen und Analysten bleiben bei ihren vertrauten Tools. Classifyre stellt jede verwaltete Tabelle und jedes Data Product (products.<slug>.<port>) über einen PostgreSQL-kompatiblen TLS-Endpunkt bereit – mit persönlichen, befristeten und widerrufbaren Zugängen für Power BI, Excel, Tableau, DBeaver sowie ODBC/JDBC.",
          "KI-Assistenten (Claude, ChatGPT, Copilot) greifen über MCP auf exakt denselben Katalog zu und erhalten Geschäftskontext, Grenzen, Live-Zustand und Zertifizierungsstatus unter den echten Gruppenrechten und Masken der angemeldeten Person.",
        ],
        facts: [
          "Power BI, Excel, Tableau & psql über TLS",
          "Persönliche, befristete SQL-Verbindungen",
          "KI-Agenten via MCP mit Kontext & Health",
          "Jeder SQL- & MCP-Zugriff protokolliert",
        ],
        href: docs.sqlConnections,
        linkLabel: "SQL- & BI-Verbindungen",
        media: "bi",
        caption:
          "Power BI und MCP-KI-Agenten nutzen dasselbe zertifizierte Data Product – mit identischer Maskierung und lückenlosem SQL-Leseprotokoll.",
      },
      {
        id: "govern",
        step: "Sich selbst prüfendes Vertrauen & Audit",
        title:
          "Live-Zertifizierung, Datenqualität und offene ODPS- / ODCS-Verträge",
        body: [
          "Jedes verwaltete Asset und jedes Data Product führt benannte Owner, Stewards und Custodians, geplante Datenqualitäts- und Aktualitätsprüfungen sowie sich selbst prüfende Zertifizierung: Veraltet eine Quelle oder driftet ein externes Schema, sinkt der Zustand automatisch und das Certified-Siegel pausiert sich selbst.",
          "Jeder Tabellenlesezugriff per SQL, Export, jede Rechteänderung und jede Owner-Freigabe wird mit Person, Zeitpunkt und Werkzeug (Workbench, Power BI, Excel, SQL, MCP oder Agent) erfasst und als Linux Foundation / Bitol ODCS v3.2.0 & ODPS v1.1.0 exportiert – belastbar für DSGVO, EU AI Act Art. 10 (2. Dez. 2027), EU Data Act (B2B-Datenteilung mit Geschäftsgeheimnisschutz), NIS2 und DORA.",
        ],
        facts: [
          "Sich selbst pausierende Certified-Siegel",
          "Geplante Qualitätsregeln & kontrollierte Triage",
          "Live-Nutzung, Blast-Radius & Änderungshistorie",
          "Offene Datenverträge & Produkte (ODCS v3.2 + ODPS v1.1)",
        ],
        href: docs.governance,
        linkLabel: "Governance- & Audit-Doku",
        secondaryHref: "/de/automatisierte-data-governance/",
        secondaryLinkLabel: "Automatisierte Data Governance",
        media: "govern",
        caption:
          "Verantwortung zugewiesen, Masken durchgesetzt, Qualitätsregeln bestanden, Nutzung erfasst und Bitol ODPS v1.1 + ODCS v3.2 exportiert.",
      },
    ],
  },

  spotlight: {
    marker: "Data Products Katalog",
    title: "Einblick in den echten Data-Products-Katalog.",
    lede: "Ein durchsuchbarer Katalog, in dem Fachbereiche, Data Engineers und KI-Assistenten zertifizierte Datenprodukte finden – egal ob live in SQL gebaut oder in dbt, Databricks bzw. Spark materialisiert.",
    points: [
      "Eine gesteuerte SQL-Adresse (products.<slug>.<port>) für Live-Abfrage- und externe Pipeline-Tabellen.",
      "Live-Zustand, 30-Tage-Nutzungskurven, Abkündigungshinweise und sich selbst prüfende Certified-Siegel.",
      "Native Bitol ODPS v1.1 + ODCS v3.2 Dateien und maschinenlesbarer KI-Kontext für MCP eingebaut.",
    ],
    ctaPrimary: "Data Products entdecken",
    ctaDocs: "Dokumentation lesen",
    frameLabel: "Classifyre · Data Products Katalog",
    badges: ["Certified", "Built elsewhere", "Healthy", "ODPS v1.1"],
    imageAlt:
      "Classifyre Data-Products-Katalog mit Regional Revenue (Certified, Healthy, v2.0.0), Daily Revenue Mart (Built elsewhere, Promoted), EU Retention Cohort (Proposed) und Legacy Regional Pipeline mit Abkündigungshinweis",
    caption:
      "Live-Abfrage- und extern erstellte Data Products Seite an Seite in Classifyre – mit Vertrauensstatus, Live-Zustand, Nutzungskurven und Auslaufhinweisen.",
  },

  tin: {
    title: "Jeder Datensatz bekommt ein Etikett.",
    lede: "Ein Data Product ist ein Datensatz mit Verantwortlichen, einem Vertrag und Regeln, die halten. Drehen Sie die Dose und lesen Sie nach.",
    canvasLabel:
      "Eine Dose mit einem Etikett auf allen vier Seiten. Zum Drehen ziehen.",
    hint: "Zum Drehen ziehen",
    seal: "Zertifiziert",
    sides: [
      {
        choose: "Was ist drin?",
        say: "Masken wandern mit den Spalten mit. Niemand kann sie später lockern.",
        rows: [
          { key: "Name", value: "geschwärzt" },
          { key: "IBAN", value: "letzte vier" },
          { key: "E-Mail", value: "gehasht" },
          { key: "Umsatz", value: "Klartext" },
          { key: "SV-Nummer", value: "gesperrt", mark: "stop" },
        ],
      },
      {
        choose: "Wer bürgt dafür?",
        say: "Eine namentlich genannte Person, und Prüfungen laufen nach Zeitplan. Veralten die Daten, geht das Siegel von selbst ab.",
        rows: [
          { key: "Verantwortlich", value: "Anna Müller" },
          { key: "Vertrag", value: "ODCS v3.2" },
        ],
      },
      {
        choose: "Wer darf ran?",
        say: "Rechte gehören den Gruppen aus Ihrem eigenen Verzeichnis. Eine Freigabe kann ein Enddatum haben.",
        rows: [
          { key: "Analyse", value: "maskiert" },
          { key: "Finanz", value: "Klartext" },
          { key: "KI-Agenten", value: "wie die Person" },
          { key: "Alle anderen", value: "erst fragen", mark: "stop" },
        ],
      },
      {
        choose: "Wohin geht es?",
        say: "Eine Adresse für jedes Werkzeug. Jeder Zugriff per SQL oder KI ist protokolliert.",
        rows: [
          { key: "Power BI", value: "live", mark: "ok" },
          { key: "Excel", value: "live", mark: "ok" },
          { key: "SQL", value: "live", mark: "ok" },
          { key: "Claude, ChatGPT", value: "MCP", mark: "ok" },
        ],
      },
    ],
    stale: "Daten veralten lassen",
    fresh: "Frische Daten holen",
    staleSay:
      "Das Siegel ist ab. Es kommt zurück, sobald die Daten wieder frisch sind.",
    more: "Den echten Katalog ansehen",
    fyreAlt: "Mr. Fyre beugt sich vor und zeigt auf das Etikett",
  },

  readers: {
    readers: {
      masked: {
        name: "Lena · BI-Analystin (EU)",
        role: "Maskiert · alle Regionen",
      },
      clear: { name: "Tom · Finance Steward", role: "Klartext-Freigabe" },
    },
    rowsLabel: (n: number) => (n === 1 ? "1 Zeile" : `${n} Zeilen`),
    variants: [
      {
        id: "select",
        label: "SELECT",
        note: "Dieselbe Abfrage, unterschiedliche Rechte. Lena sieht geschwärzte Namen und die letzten vier IBAN-Stellen; Tom liest dank befristeter Freigabe im Klartext.",
      },
      {
        id: "where",
        label: "WHERE",
        note: "Ein Filter auf eine unmasked IBAN liefert für Lena null Treffer – die Maskierung greift in der Abfrage, sodass Werte nicht erraten werden können.",
      },
      {
        id: "join",
        label: "JOIN",
        note: "Deterministisch gehashte E-Mails lassen sich tabellenübergreifend verknüpfen: Lena wertet Support-Tickets aus, ohne eine einzige Adresse zu sehen.",
      },
      {
        id: "group",
        label: "GROUP BY",
        note: "Zählungen und Aggregationen funktionieren zuverlässig auf maskierten Spalten – volle Aussagekraft bei geschützten Identitäten.",
      },
    ],
    caption:
      "Admins sehen standardmäßig keine Klartext-Werte. Klartext-Freigaben lassen sich befristen, und jeder Tabellenlesezugriff per SQL wird protokolliert.",
    link: "So funktioniert die Maskierung",
  },

  demo: deDemo,

  sectors: {
    marker: "Praxisszenarien",
    title: "Eine Tabelle. Passende Regeln für jede Gruppe.",
    lede: "Ob in Österreich, der EU, Nordamerika oder weltweit: Das Prinzip bleibt konsistent – jede Gruppe sieht nur die Zeilen, Spalten und Schutzstufen, die zu ihrer Aufgabe passen.",
    columns: {
      sector: "Branche & Bereich",
      data: "Typische Quellen",
      finds: "So greift die mehrstufige Governance",
    },
    rows: [
      {
        sector: "Unternehmensgruppen & mittelständische Beteiligungen",
        data: "SQL Server, PostgreSQL/MySQL, Salesforce/HubSpot/Dynamics 365, lokale ERPs, Power BI & auslaufendes Purview Data Map",
        finds:
          "Konzern-Controlling und Power BI nutzen binnen Wochen zertifizierte, gesellschaftsübergreifende Datenprodukte – Fabric-freie Alternative zu Microsoft Purview – während jede Tochter nur eigene Zeilen und maskierte PII sieht.",
      },
      {
        sector: "Datenintensive B2B-SaaS-, FinTech- & dbt-/Databricks-Teams",
        data: "PostgreSQL/SQL Server, dbt-, Databricks- & Snowflake-Gold-Tabellen, Delta/Iceberg, CRMs & MCP-KI-Agenten",
        finds:
          "Bindet bestehende Gold-Marts ohne Pipeline-Neubau als externe Data Products ein, verhindert defekte Dashboards durch paralleles v2-Versioning und ersetzt statische API-Keys durch persönliche MCP-Tokens.",
      },
      {
        sector: "Regulierter Mittelstand, Industrie & Logistik",
        data: "On-Premises SQL Server/PostgreSQL/ODBC, Parquet-Telemetrie, Dynamics 365, Dateiserver, Power BI & Excel",
        finds:
          "Ersetzt CSV-Leaks und geteilte Passwörter durch revisionssichere Datenprodukte – belastbar für DSGVO, EU Data Act (B2B-Datenteilung ohne Preisgabe von Geschäftsgeheimnissen), EU AI Act Art. 10 und NIS2/BSIG.",
      },
      {
        sector: "Finanzdienstleister, Versicherungen & öffentliche Hand",
        data: "Kundenstamm, Schadens- & KYC-Register, Fachverfahren, Delta- & Iceberg-Lakes, Oracle/ODBC",
        finds:
          "Fachbereiche und Aktuare arbeiten live mit geschwärzten Namen, letzten vier IBAN-Stellen und Zeilenfiltern; Compliance hält befristeten Klartext mit DORA-, NIS2- und DSGVO-tauglichem Leseprotokoll.",
      },
    ],
    footnote:
      "Alle Szenarien laufen auf demselben Apache-2.0-Kern – ohne separate Module oder kostenpflichtige Zusatzpakete.",
    compareBox: {
      marker: "Open-Source- & Enterprise-Plattformen im Vergleich",
      title: "Wie Classifyre im Architekturvergleich abschneidet",
      lede: "Ehrliche, quellenbasierte Vergleiche zu Lizenzierung, Profiling-Kosten, dynamischer Maskierung und Betriebsaufwand.",
      cards: [
        {
          badge: "Purview-Abkündigung · Nov. 2027",
          title: "Classifyre vs. Microsoft Purview",
          body: "Purview Data Governance endet am 12. Nov. 2027 (neue Konten bereits gesperrt). Der Fabric-freie 100-%-Apache-2.0-Ausstieg für SQL Server, Entra ID & Power BI.",
          href: "/microsoft-purview-alternative",
          cta: "Mit Purview vergleichen",
          featured: true,
        },
        {
          badge: "3-Wege-Vergleich · Dez 2026",
          title: "DataHub vs. OpenMetadata vs. Classifyre",
          body: "Commit-basiertes Audit zu Profiling, Sampling, Collate Community License 1.0 und live maskiertem SQL, BI & MCP.",
          href: "/datahub-openmetadata-comparison",
          cta: "Alle drei vergleichen",
          secondaryHref:
            "/blog/articles/datahub-openmetadata-source-code-audit",
          secondaryLabel: "Zum Code-Audit",
          featured: true,
        },
        {
          badge: "Zero-Copy-Sharing-Audit · Dez 2026",
          title: "Delta Sharing vs. Classifyre – oder beides?",
          body: "Dateien für große Mengen, gesteuerte Antworten für Kontrolle: live auf denselben Delta-Tabellen getestet. Und Classifyre liest Delta Shares als Quelle, mit PII-Scan, Maskierung und Lineage.",
          href: "/delta-sharing-alternative",
          cta: "Mit Delta Sharing vergleichen",
          secondaryHref:
            "/blog/articles/delta-sharing-opensharing-source-code-audit",
          secondaryLabel: "Zum Code-Audit",
          featured: false,
        },
        {
          badge: "Enterprise-Governance",
          title: "Classifyre vs. Immuta",
          body: "Selbst betriebenes 100-%-Apache-2.0-Modell vs. proprietäre Enterprise-Suite.",
          href: "/immuta-alternative",
          cta: "Mit Immuta vergleichen",
          featured: false,
        },
        {
          badge: "Lakehouse-Metastore",
          title: "Classifyre vs. Unity Catalog",
          body: "Systemübergreifende Datenbanken, CRMs, Iceberg & BI vs. Databricks-fokussierte Governance.",
          href: "/unity-catalog-alternative",
          cta: "Mit Unity Catalog vergleichen",
          featured: false,
        },
      ],
    },
    links: [
      { label: "Data Products", href: routes.dataProducts },
      {
        label: "vs. Microsoft Purview",
        href: "/microsoft-purview-alternative",
      },
      {
        label: "Berechtigungskonzept umsetzen",
        href: "/berechtigungskonzept-umsetzen",
      },
      { label: "Unterstützte Quellen", href: routes.sources },
      {
        label: "vs. DataHub & OpenMetadata",
        href: "/datahub-openmetadata-comparison",
      },
      { label: "vs. Delta Sharing", href: "/delta-sharing-alternative" },
      { label: "vs. Immuta", href: "/immuta-alternative" },
      { label: "vs. Unity Catalog", href: "/unity-catalog-alternative" },
      { label: "Über Classifyre", href: routes.madeInEurope },
    ],
  },

  convert: {
    marker: "Open Source, von Ihnen betrieben",
    title: "100 % Open Source. In Ihrer Hand.",
    lede: "Jede Funktion von Classifyre steht offen unter Apache-2.0 und läuft auf Ihren eigenen Servern – niemals Multi-Tenant-SaaS. Installieren Sie es selbst, mit Ihrem eigenen Team oder dem Integrator, mit dem Sie bereits arbeiten.",
    paths: [
      {
        label: "Classifyre evaluieren",
        text: "Unsicher, ob es zu Ihren Quellen, Ihrem Identity Provider oder Ihren Maskierungsregeln passt? Fragen Sie vor der Installation – wir antworten lieber ehrlich, als dass Sie raten müssen.",
      },
      {
        label: "Quellen und Umgebungen, die wir noch nicht kennen",
        text: "Ein Altsystem, eine interne API, eine ungewöhnliche Verzeichnisstruktur oder ein abgeschotteter Cluster – erzählen Sie uns davon. Das fließt in die Weiterentwicklung ein.",
      },
      {
        label: "Fehler und Funktionswünsche",
        text: "Eröffnen Sie ein Issue auf GitHub, damit andere mitlesen können – oder schreiben Sie uns, wenn Sie es lieber nicht öffentlich posten möchten.",
      },
      {
        label: "Sicherheitsmeldungen",
        text: "Schwachstellen bitte per E-Mail mit „Security“ im Betreff melden, nicht als öffentliches Issue.",
      },
    ],
    tailoringTitle: "Fragen oder eine ungewöhnliche Umgebung?",
    tailoringLede:
      "Es gibt keine Enterprise-Edition und keine gesperrten Funktionen. Wenn Sie Classifyre ausprobieren und etwas unklar ist oder Ihre Umgebung anders aussieht, als die Dokumentation annimmt, freuen wir uns von Ihnen zu hören.",
    ctaPrimary: "Kontakt aufnehmen",
    ctaSecondary: "Installationsleitfaden",
    ctaShowcase: "Live-Demo ansehen",
    ctaBlog: "Fachartikel lesen",
  },

  faq: {
    marker: "Häufige Fragen",
    title: "Klare Antworten für Management, IT und Datenschutz.",
    lede: "",
    items: [
      {
        q: "Was ist Classifyre?",
        a: "Classifyre ist Open-Source-Software für Data Governance (Apache-2.0), die Sie mit Docker, Kubernetes oder OpenShift auf eigenen Servern betreiben. Sie durchsucht Datenbanken, Lakehouses, Dateispeicher und Geschäftsanwendungen nach Personendaten und Zugangsdaten, maskiert sensible Spalten während der Abfrage, packt Tabellen in Data Products mit Verantwortlichen und Vertrag und protokolliert jeden Lesezugriff. Gearbeitet wird weiter mit Power BI, Excel oder SQL, und KI-Assistenten verbinden sich über MCP.",
      },
      {
        q: "Können wir Claude, ChatGPT oder einen eigenen KI-Agenten mit unseren Daten verbinden?",
        a: "Ja. Classifyre hat einen MCP-Server. Claude, ChatGPT, Copilot, Cursor und andere MCP-Clients verbinden sich mit einem persönlichen Token. Der Assistent hat dann die Rechte der Person, die das Token erstellt hat: dieselben Tabellen, dieselben Zeilen, dieselben Masken, und seine Zugriffe stehen im Protokoll. Sie können auch eigene Agenten in Classifyre bauen, ihnen in einfachen Worten sagen, was sie tun sollen, und je Bereich entscheiden, ob sie handeln oder nur vorschlagen dürfen. Sie laufen mit Claude, Gemini, OpenAI oder einem Modell, das Sie selbst betreiben.",
        href: "/automated-data-governance/",
        linkLabel: "So genehmigen Agenten Routinefälle",
      },
      {
        q: "Was unterscheidet Classifyre von proprietären Systemen wie Microsoft Purview, Immuta oder Unity Catalog?",
        a: "Proprietäre Lösungen binden Governance oft an eine einzelne Cloud-Plattform (wie Unity Catalog an Databricks oder Microsoft Fabric OneLake) oder verlangen hohe kommerzielle Lizenzen und SaaS-Abhängigkeiten. Wichtig für 2027: Microsoft Purview Data Governance (Unified Catalog & Data Map) wird zum 12. November 2027 eingestellt – neue Konten sind bereits gesperrt (Microsoft 365 Security/Compliance ist davon nicht betroffen). Für hybride SQL-Server- und Power-BI-Landschaften bietet Classifyre den Fabric-freien 100-%-Apache-2.0-Ausstieg auf eigener Infrastruktur über 41 eingebaute Konnektoren plus Custom Python SDK (42 Quelltypen), mit Live-Maskierung, Linux Foundation / Bitol ODPS v1.1 + ODCS v3.2 Data Products, persönlichem MCP und Audit-Log.",
        href: "/de/microsoft-purview-alternative/",
        linkLabel: "Mit Microsoft Purview vergleichen",
      },
      {
        q: "Ersetzt Classifyre unsere bestehenden ETL-Pipelines, unser IAM oder unsere BI-Tools?",
        a: "Nein. Classifyre integriert sich bewusst in Ihre bestehende Landschaft. Behalten Sie Ihre ETL-Strecken, dbt-Modelle, Ihren Identity Provider (Entra ID, Active Directory, Okta, OIDC/SAML) sowie Power BI, Excel und Tableau. Classifyre wirkt als zentrale Governance- und Zugriffsschicht darüber.",
      },
      {
        q: "Wie funktionieren Spaltenmaskierung und Zeilenfilter für verschiedene Gruppen?",
        a: "Berechtigungen folgen immer Ihren Verzeichnisgruppen. Auf jeder Quelltabelle und jedem Data Product können Sie Zeilen pro Gruppe filtern (z. B. nach Region oder Abteilung), sensible Spalten geschwärzt, mit den letzten vier Stellen, als gehashte Pseudonymisierung, geleert oder verborgen ausliefern und Restricted-Felder über SQL und Lineage hinweg hart sperren. Verschiedene Gruppen erhalten auf derselben Tabelle automatisch unterschiedliche Sichten – und Workspace-Admins lesen standardmäßig keinen Klartext.",
      },
      {
        q: "Wie schlagen Teams gesteuerte Data Products vor, bauen und veröffentlichen sie?",
        a: "Jede Person kann ein Data Product auf dem visuellen Canvas (Spalten sichtbar, ohne Rohzeilen) oder per MCP vorschlagen. Ein Datenteam übernimmt den Vorschlag und verbindet entweder bis zu 8 Systeme live per SQL – unterstützt vom In-App-KI-Canvas-Chat – oder bindet fertige Gold-Tabellen aus dbt, Databricks, Spark oder Airflow mit expliziter Spaltenwahl und automatischer 5-Hop-Lineage an. Quelltabellen-Owner erteilen befristete Freigaben (oder delegieren sichere maskierte Fälle per Approve-by-Exception), Quellmasken gelten als unabschwächbare Untergrenze, v2-Schemaänderungen laufen parallel bis zur Umschaltung, und jedes Datenprodukt exportiert als Bitol ODPS v1.1 + ODCS v3.2.",
        href: "/de/data-products/",
        linkLabel: "Data Products entdecken",
      },
      {
        q: "Welche Detektoren sind enthalten – und können wir eigene Geschäftsregeln erkennen?",
        a: "Classifyre bringt fertige Pakete für personenbezogene Daten (inkl. AT/DE/CH-, EU- und internationaler Kennungen) sowie Secrets mit. Darüber hinaus erstellen Sie eigene fachspezifische Detektoren – von schnellen Regex- und Python-Regeln über schlanke lokale CPU-KI-Modelle (Zero-Shot-Extraktion, Text- und Bildklassifikation) bis zu Entscheidungsmodellen und privaten LLMs.",
      },
      {
        q: "Wie verbinden sich Power BI, Excel, SQL und ODBC-Werkzeuge?",
        a: "Classifyre bietet einen TLS-verschlüsselten, PostgreSQL-kompatiblen Endpunkt. Jede Person erstellt ihre eigene, befristete und widerrufbare Verbindung für Power BI, Excel, Tableau, DBeaver oder beliebige ODBC/JDBC-Clients – ganz ohne geteilte Datenbankpasswörter. Jede Abfrage setzt Zeilenfilter und Spaltenmasken durch und protokolliert Zugriff samt Werkzeug.",
      },
      {
        q: "Gibt es eine kostenpflichtige Enterprise-Edition oder ist wirklich alles Open Source?",
        a: "Alle Funktionen stehen unter Apache-2.0 im offenen Quellcode: SSO, Rollen, Zeilenfilter, dynamische Maskierung, SQL/BI-Gateway, Live-Abfrage- und externe Data Products, Bitol ODPS v1.1 & ODCS v3.2 Export/Import, Audit-Log und Helm-Chart. Wir sperren keine Sicherheitsfunktionen hinter einer Enterprise-Lizenz und betreiben kein Multi-Tenant-SaaS. Sie betreiben es selbst – mit Ihrem eigenen Team oder dem Integrator, mit dem Sie bereits arbeiten.",
      },
      {
        q: "Wo läuft Classifyre – verlassen Daten jemals unsere Infrastruktur?",
        a: "Classifyre läuft vollständig auf Ihrer eigenen Infrastruktur – lokal mit Docker zur Evaluierung oder produktiv auf Kubernetes und OpenShift, On-Premises, im eigenen Rechenzentrum oder in Ihrer Cloud (AWS, Azure, Google Cloud). Wenn Sie optional einen externen KI-Dienst anbinden, verlassen die dorthin gesendeten Daten Ihre Umgebung; ein komplett abgeschotteter Offline-Betrieb ist ebenfalls möglich.",
      },
      {
        q: "Wie unterscheidet sich Classifyre von Delta Sharing oder OpenSharing?",
        a: "Delta Sharing und OpenSharing geben zeitlich begrenzte URLs oder Storage-Zugangsdaten aus, damit Spark- oder Python-Clients Parquet-Dateien direkt aus dem Object Storage laden – die Rechenleistung trägt der Empfänger. Das eignet sich für sehr große Rohdatentransfers, bietet im Protokoll jedoch weder Zeilenfilter noch Spaltenmaskierung (Databricks lehnt das direkte Teilen maskierter oder zeilengefilterter Tabellen ab), und der selbst gehostete OpenSharing-Referenzserver ist noch früh im Aufbau und auf Delta beschränkt. Classifyre arbeitet im Abfragepfad: Es liest Delta, Iceberg, Parquet, Databricks-Delta-Tabellen, PostgreSQL, MySQL, SQL Server und CRMs ohne Kopieren direkt an der Quelle, erzwingt automatische PII-Maskierung und Zeilenfilter in jeder Abfrage und jedem Data Product, bedient Power BI, Excel, Tableau, ODBC und MCP-KI-Agenten über TLS und protokolliert jeden Tabellenlesezugriff per SQL – 100 % Apache-2.0 und selbst gehostet. Beide arbeiten auch zusammen: Ab v0.9.23 liest Classifyre Delta Shares als Quelle, sodass der Empfänger eines Shares ihn auf personenbezogene Daten prüfen, maskieren und unter eigenen Regeln abfragen kann.",
      },
      {
        q: "Wie skaliert Data Governance bei hunderten Data Products und KI-Anfragen?",
        a: "Classifyre ersetzt manuelle Ticket-Staus durch Data Governance nach dem Ausnahmeprinzip: Persönliche Automatisierte Agenten mit den Live-Rechten ihres Owners können routinemäßige maskierte Zugriffsanfragen sowie sichere maskierte Owner-Freigaben für Data Products auf Basis harter DuckDB-Masken und Zeilenfilter automatisch freigeben und Klartext- oder Restricted-Anfragen an einen Menschen eskalieren. Wird ein neues Datenprodukt vorgeschlagen, prüfen Agenten zuerst bestehende zertifizierte Produkte, damit Teams Live-Ports wiederverwenden statt Kopien anzuhäufen. Bei defekten Quellen oder ODCS-Qualitätsverstößen verfolgt die nicht-destruktive Triage betroffene Data Products und legt eine Empfehlung im Dashboard ab – startend im Nur-Lesen-Trockenlauf, getrennt im Agent-Kanal protokolliert und ohne jemals in Quelldatenbanken zu schreiben.",
        href: "/de/automatisierte-data-governance/",
        linkLabel: "Automatisierte Data Governance ansehen",
      },
    ],
  },

  incident: {
    metaTitle: "Open-Source-Vorfallbearbeitung bei Datenabfluss",
    metaDescription:
      "Wenn personenbezogene Daten oder Zugangsdaten abfließen: priorisierte Befunde, systemübergreifende Fingerabdrücke, strukturierte Fälle und transparente Vorprüfung.",
    breadcrumb: "Vorfallbearbeitung",
    chip: "Anwendungsfall · Vorfallbearbeitung",
    titleLead: "Wenn sensible Daten abfließen,",
    titleHighlight: "schnell aufklären.",
    lede: "Tägliche Governance verhindert die meisten Vorfälle. Wenn dennoch eine Kundenliste per E-Mail abfließt oder ein Schlüssel in einem Repository auftaucht, unterstützt dieselbe Erkennungs-Engine Ihre Aufklärung: Dauerabfragen, systemübergreifende Fingerabdrücke, dokumentierte Fälle und transparente Vorprüfung.",
    ctaPrimary: "Live-Fall ansehen",
    ctaSecondary: "Fallakten lesen",
    points: {
      marker: "Funktionen",
      title: "Vom ersten Hinweis zum belastbaren Ergebnis.",
      items: [
        {
          title: "Dauerabfragen",
          body: "Gespeicherte Fragestellungen (z. B. „PII verlässt die Organisation“), die bei jedem Scan passende Befunde automatisch hervorheben.",
          href: docs.inquiry,
        },
        {
          title: "Systemübergreifende Fingerabdrücke",
          body: "Deterministischer Duplikat- und Ähnlichkeitsabgleich, der abgeflossene Dateien zuverlässig mit ihrer internen Quelle verknüpft.",
          href: docs.duplicates,
        },
        {
          title: "Fälle & Belege",
          body: "Strukturierte Arbeitsbereiche, die Belege bündeln, Hypothesen gegenüberstellen und den Entscheidungsweg dokumentieren.",
          href: docs.cases,
        },
        {
          title: "Kontrollierter Autopilot",
          body: "Automatisierte Agenten pflegen Fingerabdrücke und entwerfen Fallzusammenfassungen zwischen Scans – jeder Schritt ist protokolliert und steuerbar.",
          href: docs.autopilot,
        },
      ],
      linkLabel: "Zur Dokumentation",
    },
    faq: [
      {
        q: "Wie hängt die Vorfallbearbeitung mit der Data-Governance-Plattform zusammen?",
        a: "Beide nutzen dieselben Open-Source-Konnektoren und dieselbe Erkennungs-Engine. Governance steuert den täglichen Datenzugriff; die Vorfallbearbeitung greift, sobald ein Detektor einen unerwarteten Abfluss oder ein exponiertes Secret meldet.",
      },
      {
        q: "Handelt der Autopilot ohne menschliche Freigabe?",
        a: "Nein. Im Observe-only-Modus bleibt jeder Schritt ein Vorschlag zur Freigabe oder Ablehnung, jede Aktion wird protokolliert, und Hintergrund-Agenten lesen niemals direkt Tabellenzeilen.",
      },
      {
        q: "Können Security-Teams diesen Teil eigenständig nutzen?",
        a: "Ja. Verbinden Sie Repositories, Buckets, Mail-Gateways oder Wikis, aktivieren Sie Secret- und PII-Detektoren und starten Sie sofort – kontrollierten SQL-Zugriff und Maskierung schalten Sie bei Bedarf hinzu.",
      },
    ],
  },
};

export default de;
