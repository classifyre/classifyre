import type { HomeCopy } from "@site/src/content/home";

const de: HomeCopy = {
  layer: {
    title: "Eine Schicht zwischen Ihren Daten und allen, die sie brauchen.",
    lede: "Classifyre ist Open-Source-Software für Data Governance, die Sie selbst betreiben. Ihre Datenbanken bleiben, Ihre Werkzeuge bleiben. Es kommt dazwischen.",
    sourcesTitle: "Ihre Daten bleiben, wo sie sind",
    sourcesAll: (n) => `Alle ${n} Quellen`,
    toolsTitle: "Ihre Werkzeuge bleiben gleich",
    tools: [
      { id: "bi", name: "Power BI, Tableau" },
      { id: "sheet", name: "Excel" },
      { id: "sql", name: "SQL, Notebooks" },
      { id: "ai", name: "Claude, ChatGPT, Copilot" },
    ],
    label: "Was Classifyre macht",
    features: [
      {
        name: "Findet Personendaten",
        say: "Durchsucht Tabellen, Dateien, Wikis und Tickets und markiert Namen, IBANs, Passwörter und alles, was Sie selbst festlegen.",
        link: "Was es lesen kann",
        href: "/sources",
      },
      {
        name: "Regelt, wer was sieht",
        say: "Zeilen und Spalten je Gruppe. Die Gruppen kommen aus dem Verzeichnis, das Sie schon haben.",
        link: "Berechtigungskonzept umsetzen",
        href: "/data-access-governance",
      },
      {
        name: "Packt Data Products",
        say: "Datensätze mit Verantwortlichen, Vertrag und Version, in einem Katalog, in dem man Zugriff anfragt.",
        link: "Data Products",
        href: "/data-products",
      },
      {
        name: "Lässt Agenten arbeiten",
        say: "Sie beantworten harmlose Anfragen und reparieren gescheiterte Scans. Der Rest kommt zu Ihnen.",
        link: "Automatisierte Data Governance",
        href: "/automated-data-governance",
      },
      {
        name: "Merkt sich, wer was las",
        say: "Person, Tabelle, Werkzeug und Zeit. Wenn etwas nach außen gelangt, beginnen Sie mit Fakten.",
        link: "Vorfallbearbeitung",
        href: "/use-cases/incident-response",
      },
    ],
    base: "Anmeldung und Gruppen aus Entra ID, Active Directory oder Okta",
    host: "Läuft auf Ihren Servern",
  },
  chain: {
    title: "Eine Tabelle geht vom Band.",
    sceneLabel:
      "Eine Stahldose auf einem Förderband. Sie fährt durch drei Maschinen, die sie prüfen, ihre Regeln drucken und sie versiegeln, und steht am Ende dort, wo Power BI, SQL und ein KI-Agent von ihr lesen.",
    label: "Stationen",
    play: "Abspielen",
    pause: "Anhalten",
    machines: ["Scan", "Regeln", "Siegel"],

    screens: { bi: "Power BI", sql: "SQL", ai: "KI-Agent" },
    question: "Was ist heute neu?",
    tables: [
      {
        name: "Bestellungen",
        source: "PostgreSQL",
        type: "POSTGRESQL",
        owner: "Anna Müller",
        columns: [
          { key: "kunde", found: "Person", seen: "geschwärzt" },
          { key: "email", found: "E-Mail", seen: "gehasht" },
          { key: "adresse", found: "Adresse", seen: "geschwärzt" },
          { key: "betrag", found: "", seen: "Klartext" },
          { key: "status", found: "", seen: "Klartext" },
        ],
        access: [
          { key: "Analyse", value: "maskiert" },
          { key: "Finanz", value: "Klartext" },
          { key: "KI-Agenten", value: "wie die Person" },
          { key: "Alle anderen", value: "erst fragen", mark: "stop" },
        ],
      },
      {
        name: "Supportfälle",
        source: "Salesforce",
        type: "SALESFORCE",
        owner: "Jonas Berg",
        columns: [
          { key: "kontakt", found: "Person", seen: "geschwärzt" },
          { key: "telefon", found: "Telefon", seen: "letzte vier" },
          { key: "nachricht", found: "Kartennummer", seen: "bereinigt" },
          { key: "produkt", found: "", seen: "Klartext" },
          { key: "status", found: "", seen: "Klartext" },
        ],
        access: [
          { key: "Support", value: "Klartext" },
          { key: "Analyse", value: "maskiert" },
          { key: "KI-Agenten", value: "wie die Person" },
          { key: "Alle anderen", value: "erst fragen", mark: "stop" },
        ],
      },
      {
        name: "Gehälter",
        source: "Oracle",
        type: "ORACLE",
        owner: "Maria Costa",
        columns: [
          { key: "person", found: "Person", seen: "geschwärzt" },
          { key: "iban", found: "IBAN", seen: "letzte vier" },
          { key: "steuer_id", found: "Steuernummer", seen: "gesperrt" },
          { key: "abteilung", found: "", seen: "Klartext" },
          { key: "monat", found: "", seen: "Klartext" },
        ],
        access: [
          { key: "Personal", value: "Klartext" },
          { key: "Finanz", value: "maskiert" },
          { key: "KI-Agenten", value: "wie die Person" },
          { key: "Alle anderen", value: "erst fragen", mark: "stop" },
        ],
      },
    ],
    others: [
      {
        name: "Lieferungen",
        source: "Snowflake",
        type: "SNOWFLAKE",
        owner: "Anna Müller",
        columns: [
          { key: "fahrer", found: "Person", seen: "geschwärzt" },
          { key: "adresse", found: "Adresse", seen: "geschwärzt" },
          { key: "gewicht", found: "", seen: "Klartext" },
          { key: "route", found: "", seen: "Klartext" },
          { key: "ankunft", found: "", seen: "Klartext" },
        ],
      },
      {
        name: "Maschinendaten",
        source: "S3",
        type: "S3_COMPATIBLE_STORAGE",
        owner: "Anna Müller",
        columns: [
          { key: "maschine", found: "", seen: "Klartext" },
          { key: "bediener", found: "Person", seen: "geschwärzt" },
          { key: "temperatur", found: "", seen: "Klartext" },
          { key: "fehler", found: "", seen: "Klartext" },
          { key: "schicht", found: "", seen: "Klartext" },
        ],
      },
      {
        name: "Rechnungen",
        source: "SQL Server",
        type: "MSSQL",
        owner: "Anna Müller",
        columns: [
          { key: "firma", found: "", seen: "Klartext" },
          { key: "kontakt", found: "Person", seen: "geschwärzt" },
          { key: "iban", found: "IBAN", seen: "letzte vier" },
          { key: "betrag", found: "", seen: "Klartext" },
          { key: "faellig", found: "", seen: "Klartext" },
        ],
      },
    ],
    nothing: "nichts",
    titles: [
      "Eine Tabelle",
      "Was drinsteckt",
      "Was die Analyse sieht",
      "Wer bürgt dafür?",
    ],
    owner: "Verantwortlich",
    contract: "Vertrag",
    tablesLabel: "Tabelle auf dem Band",
    seal: "Zertifiziert",
    stations: [
      {
        name: "Quelle",
        title: "Es beginnt in Ihrem eigenen System.",
        say: "Classifyre liest die Tabelle dort, wo sie liegt. Sie müssen sie nicht erst in ein anderes Warehouse umziehen.",
        facts: [
          "Datenbanken, Lakehouses, Dateien, Wikis, CRMs",
          "Eine fehlt? Schreiben Sie sie in Python",
        ],
      },
      {
        name: "Funde",
        title: "Der Scan sagt, was drinsteckt.",
        say: "Er liest die Werte, nicht nur die Spaltennamen. Jeder Fund hat eine Bewertung und eine Begründung.",
        facts: [
          "42 Arten von Personendaten, dazu Schlüssel und Passwörter",
          "Eigene: ein Muster, Python oder ein KI-Modell",
        ],
      },
      {
        name: "Regeln",
        title: "Die Verantwortlichen legen fest, wer was sieht.",
        say: "Spalten mit Personendaten sind ab der nächsten Abfrage maskiert. Gruppen bekommen ihre Zeilen, so lange Sie es wollen.",
        facts: [
          "Masken wirken in der Abfrage selbst",
          "Eine Freigabe kann ein Enddatum haben",
        ],
      },
      {
        name: "Data Product",
        title: "Es bekommt Namen, Vertrag und Siegel.",
        say: "Eine Tabelle oder mehrere, mit SQL verbunden oder in dbt gebaut. Veralten die Daten, geht das Siegel von selbst ab.",
        facts: [
          "Die Verantwortlichen der Tabellen stimmen vorher zu",
          "Neue Versionen laufen neben der alten",
        ],
      },
      {
        name: "Nutzung",
        title: "Alle lesen von derselben Adresse.",
        say: "Jede Person bekommt ihre Zeilen und Masken, egal in welchem Werkzeug. Ein KI-Agent bekommt die der Person, die fragt.",
        facts: [
          "Für Ihre Werkzeuge sieht es aus wie PostgreSQL",
          "Ein MCP-Server für KI-Assistenten",
        ],
      },
    ],
    spans: [
      { name: "Verantwortliche und Vertrag", from: 3, to: 5 },
      {
        name: "Ein Protokoll jeder Änderung und jedes Zugriffs",
        from: 1,
        to: 5,
      },
    ],
  },
  agents: {
    title: "Claude, ChatGPT oder Ihr eigener Agent. Gleiche Regeln.",
    lede: "KI-Assistenten verbinden sich über MCP, den offenen Standard, der KI Zugang zu Werkzeugen gibt. Jeder arbeitet mit den Rechten der Person, für die er arbeitet, und mit keiner Zeile mehr.",
    sceneLabel:
      "Ein kleiner Stahlroboter an einem Förderband. Er liest eine Anfrage auf einer Karte, stempelt sie, und die Karte dreht sich um und zeigt die Antwort.",
    label: "Welche KI?",
    who: [
      {
        name: "Claude",
        say: "Geben Sie ihm eine Adresse und ein Token von Ihnen, dann fragen Sie in einfachen Worten. Er liest Ihre Tabellen mit Ihren Masken.",
      },
      {
        name: "ChatGPT",
        say: "Dieselbe Adresse, dieselben Regeln. Auch Copilot, Cursor und jeder andere MCP-Client verbinden sich so.",
      },
      {
        name: "Ihr eigener Agent",
        say: "Sie bauen ihn in Classifyre, mit ein, zwei Sätzen. Er wacht auf, wenn etwas passiert, und erledigt die Routine.",
      },
    ],
    prompt:
      "Genehmige maskierte Anfragen bis 90 Tage. Den Rest überlässt du mir.",
    promptLabel: "Was Sie ihm sagen",
    switchLabel: "Darf er selbst handeln?",
    on: "Ja, er darf handeln",
    off: "Nein, er schlägt nur vor",
    sensitive: (n, all) => `${n} von ${all}`,
    asks: {
      summary: (t) => `Fasse ${t} dieser Woche zusammen`,
      summaryAnswer: "Bitte sehr",
      summaryNote: "Mit Lenas Rechten gelesen. So steht es im Protokoll.",
      who: (t) => `Wer steht in ${t}?`,
      whoAnswer: "Namen bleiben maskiert",
      whoNote: "Lena darf sie nicht sehen, also auch Claude nicht.",
      export: (t) => `Exportiere ${t} mit allen Namen`,
      exportAnswer: "Ohne die Namen",
      exportNote: "Eine KI zu fragen ist kein Weg um die Maske herum.",
      count: (t) => `Welche Spalten in ${t} sind persönlich?`,
      countNote: "Die Antwort kommt aus dem Scan, mit Begründung.",
      request: (t) => `Lena möchte ${t}. Maskiert, 30 Tage.`,
      requestAnswer: "Genehmigt",
      requestNote: "Mit Enddatum, in Ihrem Namen, im Protokoll.",
      requestHeld: "Sie entscheiden",
      requestHeldNote: "Er schlägt vor: genehmigen. Sie klicken.",
      clear: (t) => `Tom will ${t} im Klartext. Ohne Grund.`,
      clearAnswer: "Sie entscheiden",
      clearNote: "Solche Fälle soll er Ihnen überlassen.",
      scan: "Der Nachtscan ist gescheitert. Falscher Port.",
      scanAnswer: "Repariert",
      scanNote: "Port berichtigt, Verbindung getestet, Scan läuft.",
      scanHeldNote: "Er hat den falschen Port gefunden. Sie berichtigen ihn.",
    },
    facts: [
      {
        title: "Ihre Rechte, nie mehr",
        say: "Verliert eine Person eine Rolle, verliert ihre KI sie auch.",
      },
      {
        title: "Alles im Protokoll",
        say: "Welche KI welche Tabelle gelesen hat, für wen und wann.",
      },
      {
        title: "Ihr Modell",
        say: "Claude, Gemini, OpenAI oder ein Modell, das Sie selbst betreiben.",
      },
    ],
    link: "So genehmigen Agenten Routinefälle",
  },
  cases: {
    title: "Drei Probleme, die Sie vielleicht kennen.",
    label: "Problem wählen",
    sceneLabel:
      "Gegenstände auf einem Förderband: ein Supportfall, dessen Karten- und Telefonnummer von schwarzen Balken verdeckt werden, zwei Kundeneinträge, die sich als dieselbe Person erweisen, und eine Schublade mit Akten, in der eine Lampe die Kopien findet.",
    items: [
      {
        name: "Kartennummern in Supportfällen",
        say: "In Salesforce wird alles hineingeschrieben. Classifyre findet die Nummern im Satz und verdeckt nur diese, der Text bleibt brauchbar.",
        link: "Salesforce-Daten maskieren",
        href: "/salesforce-data-governance",
      },
      {
        name: "Eine Person in zwei CRMs",
        say: "Aus gleichen Adressen werden gleiche Codes. Ihre Analyse gleicht Salesforce mit HubSpot ab und liest nie eine E-Mail-Adresse.",
        link: "CRM-Datenzugriff steuern",
        href: "/crm-data-governance",
      },
      {
        name: "Eine Kundenliste ist draußen",
        say: "Classifyre findet die weiteren Kopien in Ihren Systemen. Sie sammeln sie in einem Fall und sehen, wer die Tabelle gelesen hatte.",
        link: "Datenleck bearbeiten",
        href: "/use-cases/incident-response",
      },
    ],
    scene: {
      note: [
        "Hallo, meine Karte",
        "[4111 1111 1111 1111]",
        "wurde zweimal belastet.",
        "Tel. [+43 1 555 0142]",
      ],
      crms: ["Salesforce", "HubSpot"],
      emails: ["emma@example.com", "Emma@Example.com"],
      same: "Dieselbe Person",
      files: [
        { name: "Verträge", copy: false },
        { name: "Kunden", copy: true },
        { name: "Fotos", copy: false },
        { name: "Kunden 2", copy: true },
        { name: "Speiseplan", copy: false },
        { name: "Kunden alt", copy: true },
      ],
    },
    compare: "Sie sehen sich schon ein anderes Werkzeug an?",
    tools: [
      { name: "Microsoft Purview", href: "/microsoft-purview-alternative" },
      {
        name: "DataHub, OpenMetadata",
        href: "/datahub-openmetadata-comparison",
      },
      { name: "Unity Catalog", href: "/unity-catalog-alternative" },
      { name: "Immuta", href: "/immuta-alternative" },
      { name: "Delta Sharing", href: "/delta-sharing-alternative" },
    ],
  },
};

export default de;
