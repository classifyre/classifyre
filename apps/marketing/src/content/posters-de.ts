import type { PostersCopy } from "@site/src/content/posters";

const de: PostersCopy = {
  copies: {
    title: "Eine Kundenliste. Wie viele Kopien?",
    lede: "Jemand braucht die Daten, also exportiert sie jemand. Dann wird gemailt, umbenannt und eingefügt, und niemand weiß mehr, wer sie hat.",
    label: "Heute und mit Classifyre vergleichen",
    before: "Heute",
    after: "Mit Classifyre",
    beforeCount: "Kopien. Für keine gilt eine Regel.",
    afterCount: "Tabelle. Ein Satz Regeln, gelesen am Ursprung.",
    files: [
      { name: "kunden.xlsx", where: "Gemeinsames Laufwerk" },
      { name: "kunden_final.xlsx", where: "E-Mail-Anhang" },
      { name: "kunden_final_v2.csv", where: "Ein Laptop" },
      { name: "kunden_fuer_KI.csv", where: "In einen Chatbot kopiert" },
      { name: "kunden_backup.sql", where: "Alter Testserver" },
      { name: "kunden_agentur.zip", where: "Außer Haus" },
    ],
    table: "kunden",
    tableWhere: "Bleibt in Ihrer Datenbank",
    fyreAlt: "Mr. Fyre läuft den Kopien hinterher",
    staysTitle: "Was bleibt, wie es ist",
    stays: [
      "Ihre Datenbanken, Ihr Lakehouse, Ihre Dateien",
      "Ihre Pipelines: dbt, Databricks, Airflow",
      "Ihr Verzeichnis: Entra ID, Active Directory, Okta",
      "Ihre Werkzeuge: Power BI, Excel, Tableau",
    ],
    newTitle: "Was Classifyre dazugibt",
    adds: [
      "Es findet die personenbezogenen Daten und Secrets darin",
      "Ein Ort für Verantwortliche, Masken und Zeilenregeln",
      "Eine Adresse, von der jedes Werkzeug und jeder KI-Agent liest",
      "Ein Protokoll, wer welche Tabelle gelesen hat",
    ],
    more: "Mehr dazu, wie es sich einfügt",
  },
  sources: {
    title: "Liest es auch Ihres?",
    lede: (n) =>
      `${n} Konnektoren sind eingebaut. Sie lesen Ihre Daten dort, wo sie liegen, ohne sie zu bewegen.`,
    label: "Konnektoren durchsuchen",
    placeholder: "System eingeben, etwa Oracle",
    found: (n) => (n === 1 ? "1 Treffer" : `${n} Treffer`),
    none: "Noch nicht eingebaut. Sie können ihn mit dem SDK in Python schreiben oder uns davon erzählen.",
    sdk: "Selbst schreiben",
    ask: "Uns schreiben",
    all: "Alle Quellen",
  },
  scan: {
    title: "Text einfügen. Sehen, was drinsteckt.",
    lede: "In einer Spalte namens „Notizen“ kann alles stehen. Darum liest Classifyre die Werte, nicht nur die Namen. Probieren Sie die Idee hier aus: Das Feld läuft in Ihrem Browser und sendet nichts.",
    examples: [
      {
        name: "Ein Support-Ticket",
        text: "Hallo, hier Anna Berger. Bitte auf AT61 1904 3002 3457 3201 erstatten, nicht auf die alte Karte 4111 1111 1111 1111. Erreichbar unter anna@example.at oder +43 1 555 0142.\n\nBestellnummer 4111 1111 1111 1112",
      },
      {
        name: "Eine Konfiguration",
        text: "DB_HOST=10.0.0.12\nAWS_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE\npassword=winter-2026\nowner=ops@example.com",
      },
      {
        name: "Ein Tabellenexport",
        text: "17;Lukas Hofer;Rückruf +43 732 555 018\n18;Marie Novak;IBAN DE89 3704 0044 0532 0130 00\n19;Jonas Weber;IBAN AT61 1904 3002 3457 3202",
      },
    ],
    examplesLabel: "Mit einem Beispiel beginnen",
    inputLabel: "Text zum Prüfen",
    outputLabel: "Das wurde gefunden",
    count: (n) => (n === 1 ? "1 Befund" : `${n} Befunde`),
    nothing:
      "Nichts gefunden. Versuchen Sie eine E-Mail-Adresse oder eine IBAN.",
    kinds: {
      iban: { name: "IBAN", why: "Die Prüfziffern stimmen." },
      card: { name: "Kartennummer", why: "Die Prüfziffer stimmt." },
      email: { name: "E-Mail", why: "Eine vollständige Adresse." },
      phone: { name: "Telefon", why: "Eine internationale Nummer." },
      ssn: {
        name: "US-Sozialversicherungsnummer",
        why: "Eine Nummer, die vergeben werden kann.",
      },
      cloudKey: {
        name: "Cloud-Schlüssel",
        why: "Beginnt wie ein AWS-Schlüssel und ist so lang.",
      },
      token: {
        name: "GitHub-Token",
        why: "Beginnt wie einer und ist so lang.",
      },
      password: { name: "Passwort", why: "Es steht direkt davor." },
    },
    lookalike: "Sieht so aus, aber die Prüfziffern sind falsch. Bleibt stehen.",
    factsTitle: "Die echten Detektoren können mehr",
    facts: [
      { big: "42", small: "Arten personenbezogener Daten aus 10 Rechtsräumen" },
      {
        big: "Secrets",
        small: "Schlüssel, Tokens und Passwörter in Dateien und Tabellen",
      },
      {
        big: "Ihre",
        small:
          "Kundennummern, Projektnamen: mit einem Muster, Python oder einem lokalen KI-Modell",
      },
    ],
    more: "Mehr zu Detektoren",
  },
  masks: {
    title: "Wert verbergen. Nutzen behalten.",
    lede: "Eine Maske wirkt in der Abfrage selbst. Kein Filter und kein Join kommt an ihr vorbei. Wählen Sie eine und sehen Sie, was die Analyse noch kann.",
    label: "Maske für die Spalte IBAN wählen",
    column: "iban",
    gone: "Spalte unbekannt",
    questions: [
      "Lesen",
      "Tabellen darüber verbinden",
      "Verschiedene Werte zählen",
      "Eine Person darüber finden",
    ],
    clearLabel: "Wer den echten Wert noch sieht",
    kinds: [
      {
        name: "Klartext",
        show: "clear",
        can: [true, true, true, true],
        say: "Keine Maske. Gut für eine Stadt, nicht für eine Kontonummer.",
        clear: "Alle, die die Tabelle abfragen dürfen.",
      },
      {
        name: "Letzte vier",
        show: "partial",
        can: [false, false, false, false],
        say: "Genug, um am Telefon ein Konto zu bestätigen.",
        clear:
          "Personen mit Recht auf Klartext, die verantwortliche Person und die Stewards.",
      },
      {
        name: "Geschwärzt",
        show: "redact",
        can: [false, false, false, false],
        say: "Die Spalte ist da, ihr Inhalt nicht.",
        clear:
          "Personen mit Recht auf Klartext, die verantwortliche Person und die Stewards.",
      },
      {
        name: "Gehasht",
        show: "hash",
        can: [false, true, true, false],
        say: "Der gleiche Wert ergibt immer den gleichen Code. So lassen sich Kunden verbinden und zählen, ohne zu wissen, wer sie sind.",
        clear:
          "Personen mit Recht auf Klartext, die verantwortliche Person und die Stewards.",
      },
      {
        name: "Verborgen",
        show: "hidden",
        can: [false, false, false, false],
        say: "Die Spalte fehlt in der Tabelle. Wer sie beim Namen nennt, bekommt einen Fehler.",
        clear:
          "Personen mit Recht auf Klartext, die verantwortliche Person und die Stewards.",
      },
      {
        name: "Gesperrt",
        show: "restricted",
        can: [false, false, false, false],
        say: "Für eine Ausweisnummer: verborgen auch vor denen, die den Rest der Tabelle im Klartext lesen.",
        clear: "Nur die verantwortliche Person und die Stewards.",
      },
    ],
    yes: "ja",
    no: "nein",
    rows: "Mit Zeilen geht es genauso. Eine Regel gibt dem Büro Graz seine Grazer Kunden. Ohne Regel für Ihre Gruppe bekommen Sie keine Zeilen.",
    note: "Maskieren ist nicht Anonymisieren: Wer die anderen Spalten liest, kann vielleicht trotzdem darauf kommen, um wen es geht.",
    more: "Mehr zu Zugriff und Masken",
  },
  plug: {
    title: "Werkzeug behalten. Adresse ändern.",
    lede: "Für Ihre Werkzeuge sieht Classifyre aus wie eine PostgreSQL-Datenbank. Für einen KI-Assistenten ist es ein MCP-Server. Wählen Sie Ihres und folgen Sie den Schritten.",
    label: "Werkzeug wählen",
    copy: "Kopieren",
    copied: "Kopiert",
    tools: [
      {
        name: "Power BI",
        steps: [
          "In Classifyre: Einstellungen, SQL-Verbindungen, neue Verbindung. Das Passwort wird einmal angezeigt.",
          "In Power BI: Daten abrufen, PostgreSQL-Datenbank. Server und Datenbank einfügen.",
          "Mit Benutzer und Passwort der Verbindung anmelden. Am besten im Importmodus.",
        ],
        code: "Server:    sql.example.com:5432\nDatenbank: finance",
      },
      {
        name: "Excel",
        steps: [
          "In Classifyre eine SQL-Verbindung anlegen und Excel nennen.",
          "Den PostgreSQL-ODBC-Treiber installieren.",
          "In Excel: Daten, Daten abrufen, Aus anderen Quellen, Aus ODBC. Die Zeile einfügen.",
        ],
        code: "Driver={PostgreSQL Unicode};Server=sql.example.com;Port=5432;Database=finance;Uid=lena_excel;Pwd=…;SSLMode=verify-full;",
      },
      {
        name: "SQL",
        steps: [
          "In Classifyre eine SQL-Verbindung anlegen. Sie liest, was Sie lesen dürfen, und sonst nichts.",
          "Die Zeile ins Terminal einfügen. DBeaver, Tableau und Metabase nehmen denselben Host, Benutzer und dasselbe Passwort.",
          "Abfragen wie immer. Maskierte Spalten bleiben maskiert.",
        ],
        code: 'psql "host=sql.example.com port=5432 dbname=finance user=lena_sql sslmode=verify-full sslrootcert=system"',
      },
      {
        name: "KI-Agent",
        steps: [
          "In Classifyre im Kontomenü MCP-Verbindungen öffnen und ein Token erstellen. Es handelt als Sie.",
          "Adresse und Token in Claude, ChatGPT, Copilot oder Cursor eintragen.",
          "In normalen Worten fragen. Der Agent bekommt Ihre Rechte, Ihre Zeilen und Ihre Masken.",
        ],
        code: "https://ihr-host/mcp/\nAuthorization: Bearer cfmcp_…",
      },
    ],
    guide: "Ganze Anleitung",
    more: "Mehr zu Verbindungen",
  },
  receipt: {
    title: "Wer hat das gelesen? Siehe Beleg.",
    lede: "Jeder Lesezugriff auf eine Tabelle wird festgehalten: wer, welche Tabelle, wann und mit welchem Werkzeug. Fragen Sie ihn etwas.",
    label: "Fragen an das Protokoll",
    head: "Aktivität, 22. Dezember",
    total: (n, all) => `${n} von ${all} Einträgen`,
    questions: [
      { ask: "Alles", match: "all" },
      { ask: "Was hat die KI gelesen?", match: "ai" },
      { ask: "Was hat Lena gelesen?", match: "lena" },
      { ask: "Wer hat exportiert?", match: "export" },
      { ask: "Wer bekam Zugriff?", match: "access" },
    ],
    rows: [
      {
        time: "09:02",
        who: "Lena",
        what: "liest kunden",
        how: "Power BI",
        tags: ["lena"],
      },
      {
        time: "09:14",
        who: "Tom",
        what: "liest kunden",
        how: "psql",
        tags: [],
      },
      {
        time: "09:31",
        who: "Claude, für Lena",
        what: "liest kunden",
        how: "MCP",
        tags: ["ai", "lena"],
      },
      {
        time: "10:05",
        who: "Anna",
        what: "gibt Finanz Zugriff auf rechnungen",
        how: "bis 30. Juni",
        tags: ["access"],
      },
      {
        time: "11:40",
        who: "Tom",
        what: "exportiert rechnungen",
        how: "Excel-Datei",
        tags: ["export"],
      },
      {
        time: "14:20",
        who: "Claude, für Tom",
        what: "liest rechnungen",
        how: "MCP",
        tags: ["ai"],
      },
      {
        time: "16:48",
        who: "Lena",
        what: "liest bestellungen",
        how: "SQL-Workbench",
        tags: ["lena"],
      },
    ],
    foot: "Das Protokoll nennt Tabellen, nie die Zeilen darin.",
    note: "Es erfasst, was über Classifyre gelesen wird. Damit niemand außen herum geht, nehmen Sie Personen den direkten Datenbankzugang und geben ihn Classifyre.",
    more: "Mehr zu Qualitätsprüfungen, Verantwortlichen und Verträgen",
  },
  start: {
    title: "Womit arbeiten Sie heute?",
    lede: "Suchen Sie Ihre Situation. Jede Antwort sagt, wann Classifyre passt und wann das andere Werkzeug die bessere Wahl ist.",
    toolsTitle: "Mit einem Governance- oder Sharing-Werkzeug",
    tools: [
      { name: "Microsoft Purview", href: "/microsoft-purview-alternative" },
      {
        name: "DataHub oder OpenMetadata",
        href: "/datahub-openmetadata-comparison",
      },
      { name: "Unity Catalog", href: "/unity-catalog-alternative" },
      { name: "Immuta", href: "/immuta-alternative" },
      { name: "Delta Sharing", href: "/delta-sharing-alternative" },
    ],
    topicsTitle: "Noch keines, aber ein Problem",
    topics: [
      {
        name: "Alle können alles lesen",
        href: "/berechtigungskonzept-umsetzen",
      },
      {
        name: "Zugriffsanfragen stauen sich",
        href: "/automatisierte-data-governance",
      },
      {
        name: "Wir exportieren aus Salesforce",
        href: "/salesforce-daten-maskieren",
      },
      { name: "Wir haben mehrere CRMs", href: "/crm-datenzugriff-steuern" },
      { name: "Niemand traut den Tabellen", href: "/data-products" },
      { name: "Etwas ist abgeflossen", href: "/use-cases/incident-response" },
    ],
    more: "Beispiele nach Branche",
  },
  run: {
    title: "Testen Sie es am eigenen Laptop.",
    lede: "Ein Befehl startet alles. Keine Anmeldung, kein Lizenzschlüssel, nichts gesperrt.",
    steps: [
      "Das hier ausführen. Sie brauchen Docker.",
      "localhost:3000 öffnen und als classifyre mit dem Passwort classifyre anmelden. Sie wählen gleich ein neues.",
      "Eine Quelle verbinden und scannen. Die Befunde zeigen, was eine Regel braucht.",
    ],
    clusterTitle: "Dann auf Ihren Cluster",
    clusterSay:
      "Dieselbe Software, mit Helm auf Kubernetes oder OpenShift installiert: bei Ihnen im Haus oder in Ihrem eigenen Cloud-Konto.",
    askTitle: "Nicht sicher, ob es passt?",
    askSay:
      "Fragen Sie uns zu Ihren Quellen, Ihrem Verzeichnis oder einem Aufbau, den die Doku nicht abdeckt. Sie bekommen eine ehrliche Antwort, auch wenn sie Nein lautet.",
    ask: "Frage stellen",
    guide: "Installationsanleitung",
    github: "Code auf GitHub",
    fyreAlt: "Mr. Fyre winkt",
  },
  access: {
    label: "Wählen, wer die Tabelle öffnet",
    sceneLabel:
      "Ein Stahlschrank mit einer Tabelle voller Zahlungen. Eine Gruppe steckt ihre Schlüsselkarte ein, Rollläden schließen sich über den Zeilen, die sie nicht lesen darf, und Balken über den maskierten Spalten.",
    table: "zahlungen",
    groups: [
      {
        name: "Büro Graz",
        cities: ["Graz"],
        masked: true,
        say: "Die Zeilenregel gibt dieser Gruppe ihre Stadt. Namen und IBANs sind maskiert.",
      },
      {
        name: "Finanz",
        cities: "all",
        masked: false,
        say: "Eine Freigabe für Klartext, mit Enddatum. Nach dem 30. Juni sind die Masken wieder da.",
      },
      {
        name: "KI-Agent des Büros Graz",
        cities: ["Graz"],
        masked: true,
        say: "Er fragt mit den Rechten der Person dahinter. Gleiche Zeilen, gleiche Masken.",
      },
      {
        name: "Neue Gruppe ohne Regel",
        cities: [],
        masked: true,
        say: "Zeilenregeln sind an, und keine gilt für diese Gruppe. Also bekommt sie nichts.",
      },
    ],
    count: (n, all) => `${n} von ${all} Zeilen`,
  },
  sorter: {
    label: "Eine Anfrage wählen",
    sceneLabel:
      "Ein kleiner Stahlroboter an einem Förderband liest Zugriffsanfragen, stempelt sie und genehmigt sie oder gibt sie an einen Menschen weiter.",
    agent: "Ihr Agent",
    requests: [
      {
        name: "Bestellungen, maskiert, 90 Tage",
        fails: [],
        why: "Steht im Protokoll, mit Enddatum.",
      },
      {
        name: "Bestellungen, E-Mails im Klartext",
        fails: [2],
        why: "Klartext muss ein Mensch entscheiden.",
      },
      {
        name: "Bestellungen, alle Spalten",
        fails: [1],
        why: "Die Anfrage nennt ihre Spalten nicht.",
      },
      {
        name: "Bestellungen, ohne Enddatum",
        fails: [3],
        why: "Zugriff muss binnen eines Jahres enden.",
      },
    ],
    checks: [
      "Sagt, wofür",
      "Nennt jede Spalte",
      "Keine personenbezogenen Daten im Klartext",
      "Endet innerhalb eines Jahres",
      "Das Team darf Zeilen sehen",
    ],
    approved: "Genehmigt",
    approvedSay:
      "Ihr Agent hat in Ihrem Namen zugestimmt. Es steht im Protokoll.",
    asked: "Sie sind dran",
    askedSay:
      "Das darf der Agent nicht entscheiden. Es landet mit Begründung bei der verantwortlichen Person.",
    note: "Diese Grenzen stehen im Code, nicht im Prompt. Der Agent kann zustimmen oder weitergeben. Ablehnen kann er nie.",
  },
  scrub: {
    label: "Wählen, wo Sie den Fall lesen",
    sceneLabel:
      "Ein Supportfall auf einem Stahlständer. Ein Lichtbalken fährt über den Text, und Schilder rasten auf Kartennummer, IBAN, Telefonnummer, E-Mail-Adresse und Passwort ein.",
    views: [
      {
        name: "In Salesforce",
        say: "Der Fall, wie ihn der Support getippt hat. Classifyre ändert in Salesforce nichts.",
      },
      {
        name: "In SQL und Power BI",
        say: "Der Text bleibt lesbar, Anrufgründe lassen sich weiter zählen. Auch Namen bleiben: Diese Maske entfernt Kennungen, sie anonymisiert nicht.",
      },
    ],
    field: "Fall 00184, Beschreibung",
    parts: [
      "Anna rief wegen einer doppelten Abbuchung an. Karte ",
      { value: "4111 1111 1111 1111", tag: "card number" },
      ", Erstattung auf ",
      { value: "AT61 1904 3002 3457 3201", tag: "iban" },
      ". Rückruf unter ",
      { value: "+43 1 555 0142", tag: "phone" },
      " oder an ",
      { value: "anna@example.at", tag: "email" },
      ". Portal-Passwort ist ",
      { value: "winter-2026", tag: "secret" },
      ".",
    ],
  },
  same: {
    label: "Wählen, wie Sie die Einträge sehen",
    sceneLabel:
      "Vier Stahltafeln, ein Eintrag aus jedem CRM. Sie drehen sich von der E-Mail-Adresse auf den Code, und die drei mit gleichem Code rücken als eine Person zusammen.",
    records: [
      { crm: "Salesforce", email: "anna@example.at" },
      { crm: "HubSpot", email: "Anna@Example.at" },
      { crm: "Dynamics", email: "lukas@example.at" },
      { crm: "Attio", email: "ANNA@example.at" },
    ],
    views: [
      {
        name: "Wie gespeichert",
        say: "Vier CRMs, vier Einträge. Sind das vier Personen?",
      },
      {
        name: "Was die Analyse sieht",
        say: "Die Hash-Maske macht aus jeder Adresse einen Code. Groß- und Kleinschreibung spielt keine Rolle.",
      },
      {
        name: "Verbunden",
        say: "Gleiche Codes lassen sich verbinden, also sind drei der Einträge eine Person. Niemand musste eine Adresse lesen.",
      },
    ],
    yes: "Dieselbe Person",
    note: "Die Codes hier sind vereinfacht; Classifyre mischt ein geheimes Salt dazu.",
  },
  drums: {
    label: "Eine Art von System wählen",
    sceneLabel:
      "Stahltrommeln mit den Logos von Datenbanken, Lakehouses, Dateispeichern und Geschäftsanwendungen fahren auf einem Förderband herein. Eine Lampe geht darüber, und ein Schild sagt, was Classifyre mit jedem System kann.",
    scan: "Scan",
    sql: "Scan + SQL",
    families: [
      {
        name: "Datenbanken",
        say: "Classifyre liest die Tabellen dort, wo sie sind, und prüft die Werte, nicht nur die Spaltennamen.",
        drums: [
          { type: "POSTGRESQL", name: "PostgreSQL" },
          { type: "MSSQL", name: "SQL Server" },
          { type: "ORACLE", name: "Oracle" },
          { type: "MYSQL", name: "MySQL" },
          { type: "MONGODB", name: "MongoDB" },
        ],
      },
      {
        name: "Lakehouses",
        say: "Auch Tabellen in Iceberg, Delta und Parquet. Nichts wird vorher nach Classifyre kopiert.",
        drums: [
          { type: "SNOWFLAKE", name: "Snowflake" },
          { type: "DATABRICKS", name: "Databricks" },
          { type: "BIGQUERY", name: "BigQuery" },
          { type: "ICEBERG_REST", name: "Iceberg" },
          { type: "TRINO", name: "Trino" },
        ],
      },
      {
        name: "Dateispeicher",
        say: "Dokumente, Tabellenblätter und Exporte werden geöffnet und gelesen, auch die, die alle vergessen haben.",
        drums: [
          { type: "S3_COMPATIBLE_STORAGE", name: "S3" },
          { type: "AZURE_BLOB_STORAGE", name: "Azure Blob" },
          { type: "GOOGLE_CLOUD_STORAGE", name: "Google Cloud" },
          { type: "DROPBOX", name: "Dropbox" },
          { type: "LOCAL_FOLDER", name: "Ordner" },
        ],
      },
      {
        name: "CRMs",
        say: "Standard- und eigene Objekte, samt dem, was in die Freitextfelder getippt wurde.",
        drums: [
          { type: "SALESFORCE", name: "Salesforce" },
          { type: "HUBSPOT", name: "HubSpot" },
          { type: "DYNAMICS_365", name: "Dynamics" },
          { type: "ATTIO", name: "Attio" },
        ],
      },
      {
        name: "Wikis, Tickets, Code",
        say: "Passwörter auf einer Wiki-Seite, ein API-Schlüssel in einem Commit: Auch die findet der Scan.",
        drums: [
          { type: "CONFLUENCE", name: "Confluence" },
          { type: "JIRA", name: "Jira" },
          { type: "GIT", name: "Git" },
          { type: "MICROSOFT_365", name: "Microsoft 365" },
          { type: "KAFKA", name: "Kafka" },
        ],
      },
    ],
  },
  rack: {
    label: "Einen Schritt wählen",
    sceneLabel:
      "Eine abgeflossene Datei fällt in ein Stahlregal. Eine Lampe fährt eine Schublade entlang und hebt drei Kopien heraus, sie kommen als ein Fall zur abgeflossenen Datei, und ein Berichtsentwurf landet darauf.",
    short:
      "Eine Kundenliste ist draußen, oder ein Schlüssel liegt offen herum. Classifyre findet die Kopien und sammelt die Belege, und Sie entscheiden, was es bedeutet.",
    steps: ["Hinweis", "Kopien", "Fall", "Bericht"],
    leaked: "Kunden Export",
    tag: "Draußen",
    files: [
      { name: "Verträge 2025", copy: false },
      { name: "Kunden Liste", copy: true },
      { name: "Kunden alt", copy: true },
      { name: "Speiseplan", copy: false },
      { name: "Kunden Test", copy: true },
    ],
    caseName: "Fall 042",
    draft: "Entwurf fertig. Sie entscheiden.",
  },
  making: {
    label: "Einen Schritt wählen",
    sceneLabel:
      "Ein Data Product entsteht am Band: eine Dose aus Licht, dann aus zwei Tabellen gefüllt, unter einer Stahlglocke versiegelt und mit Power BI, SQL und einem KI-Agenten verbunden.",
    proposal: "Gesucht: 5 Spalten",
    tables: [
      { name: "bestellungen", source: "PostgreSQL" },
      { name: "konten", source: "Salesforce" },
    ],
    agreed: "Zugestimmt",
  },
  versus: {
    fits: "Was passt zu Ihnen?",
    follow: "Der Weg der Daten",
    step: "Schritt",
    calendar: {
      month: "November 2027",
      day: "12",
      say: "Purview Data Governance endet",
    },
  },
  topics: {
    "data-access-governance":
      "Sie legen fest, welche Gruppe welche Zeilen und Spalten lesen darf. Classifyre setzt das bei jeder Abfrage durch, in jedem Werkzeug.",
    "automated-data-governance":
      "Harmlose Anfragen bekommen sofort eine Antwort. Wo ein Mensch entscheiden muss, entscheidet ein Mensch.",
    "salesforce-data-governance":
      "Salesforce neben Ihren anderen Daten abfragen, live und ohne Export. Was der Support in einen Fall getippt hat, bleibt geschützt.",
    "crm-data-governance":
      "Salesforce, HubSpot, Dynamics 365 und Attio gemeinsam abfragen und dieselbe Kundin erkennen, ohne ihre Adresse zu lesen.",
    "microsoft-purview-alternative":
      "Unified Catalog und Data Map enden, Microsoft-365-Compliance bleibt. Hier steht, für wen Fabric passt und für wen Classifyre.",
    "immuta-alternative":
      "Immuta schreibt Ihre Regeln ins Warehouse. Classifyre steht vor all Ihren Systemen und ist Open Source.",
    "unity-catalog-alternative":
      "Unity Catalog steuert, was in Databricks liegt. Classifyre steuert auch, was daneben liegt.",
    "datahub-openmetadata-comparison":
      "Kataloge beschreiben Ihre Daten. Classifyre liefert sie auch aus, mit Masken. Oft ist die Frage, welcher Teil Ihnen fehlt.",
    "delta-sharing-alternative":
      "Delta Sharing übergibt Dateien. Classifyre übergibt Antworten, mit Masken. Beides arbeitet auch zusammen.",
  },
  longer: "Die längere Antwort",
  docs: "Zur Dokumentation",
  products: {
    short:
      "Ein Data Product ist ein Datensatz mit einer verantwortlichen Person, einem Vertrag und Regeln, die halten. Teams finden es, fragen es an und nutzen es in Power BI, in SQL oder über einen KI-Agenten.",
    buildLabel: "Wählen, wie es gebaut wird",
    live: "Hier verbinden, mit SQL",
    external: "Ihre dbt- oder Databricks-Tabelle behalten",
    guaranteesLabel: "Wählen, was Sie wissen möchten",
    guarantees: [
      "Kann jemand eine Maske entfernen?",
      "Wer hat zugestimmt?",
      "Ist es heute noch gut?",
      "Was bricht, wenn wir es ändern?",
      "Wie nutzt es ein KI-Agent?",
    ],
    steps: [
      "Eine Skizze",
      "Gefüllt und abgestimmt",
      "Versiegelt",
      "Offen für alle Berechtigten",
    ],
    marks: { full: "Ja", partial: "Teilweise", missing: "Nein" },
  },
  try: "Selbst ausprobieren",
  practice: "Mehr dazu",
  table: "Jeder Punkt im Einzelnen",
  sourcesLabel: "Quellen",
  notDo: "Was es nicht tut",
  next: "Weiterlesen",
};

export default de;
