import type { Locale } from "@site/src/lib/locale";

/**
 * The words of /support/: for companies that want Classifyre to fit them.
 * No prices, plans or promises about time: nothing is for sale here yet.
 */

const en = {
  crumb: "Support & contact",
  hero: {
    title: "Made to fit your company.",
    lede: "Classifyre is open source and runs on your own servers. Tell us what your company needs. The people who build it help you make it fit.",
    write: "Write to us",
    see: "See it working",
    label: "What we fit together",
    sceneLabel:
      "A machine cuts a steel key, one notch for each need of a company. At the end the key opens the lock.",
    cuts: ["Systems", "Sign-in", "Rules", "Servers"],
    lock: "Your company",
    fits: "It fits",
    steps: [
      {
        name: "Systems",
        say: "Databases, lakehouses, CRM, file shares, wikis. Is yours missing, or did you build it yourselves? Tell us, and we look at how to connect it.",
      },
      {
        name: "Sign-in",
        say: "Entra ID, Active Directory, Okta or Keycloak, with the groups you already have. Nested groups and several directories are a good reason to write.",
      },
      {
        name: "Rules",
        say: "Who may see what, for how long, and who decides. Your works council, your auditors and your own words for things set the rules.",
      },
      {
        name: "Servers",
        say: "Docker, Kubernetes or OpenShift. In your data centre, in your cloud account, or without any internet.",
      },
      {
        name: "It fits",
        say: "You run it, or the partner you already work with does. And you know whom to ask.",
      },
    ],
  },
  write: {
    title: "Put your message together.",
    lede: "Click what is true for you. We never see it until you send it.",
    groups: [
      {
        id: "role",
        name: "I am",
        many: false,
        line: "I am: ",
        options: [
          "CEO or managing director",
          "CIO or CTO",
          "Head of data",
          "Security or data protection",
          "Department head",
        ],
      },
      {
        id: "goal",
        name: "We want to",
        many: true,
        line: "We want to:",
        options: [
          "Give teams data they may use",
          "Let AI read company data safely",
          "Get ready for an audit",
          "Find personal data and secrets",
          "Share data with partners",
          "Replace another tool",
        ],
      },
      {
        id: "systems",
        name: "Our data is in",
        many: true,
        line: "Our data is in:",
        options: [
          "Databases",
          "A warehouse or lakehouse",
          "Salesforce or another CRM",
          "File shares or S3",
          "Confluence or Jira",
          "Something we built",
        ],
      },
      {
        id: "place",
        name: "It has to run",
        many: false,
        line: "It has to run: ",
        options: [
          "In our data centre",
          "In our cloud account",
          "On Kubernetes or OpenShift",
          "Without internet",
          "Not decided yet",
        ],
      },
    ],
    hello: "Hello Classifyre team,",
    blank: "…",
    more: "What else you should know:",
    subject: "Classifyre for our company",
    to: "To",
    letter: "Your message",
    send: "Open in my mail",
    copy: "Copy",
    copied: "Copied",
    or: "Or simply write to",
  },
  decide: {
    title: "For whoever has to decide.",
    items: [
      {
        q: "What would we depend on?",
        a: "Not on us. The whole product is open source under Apache 2.0, with every feature in it. It runs on your servers, your data stays in your systems, and you may change the code.",
      },
      {
        q: "What do we have to replace?",
        a: "Nothing. Databricks, dbt, Snowflake, Power BI and Excel stay. Classifyre sits between your data and the people and AI that read it.",
      },
      {
        q: "Who runs it?",
        a: "Your own team, or the integrator you already trust. We answer their questions and yours.",
      },
      {
        q: "What does it not do?",
        a: "We wrote that down too: what it stores, what it does not log, and which certificates it does not have.",
        href: "/security",
        link: "Read the security page",
      },
    ],
  },
  after: {
    title: "What happens after you write.",
    steps: [
      {
        name: "A developer reads it",
        say: "Your message goes straight to the people who write the code. There is no ticket number and no call centre.",
      },
      {
        name: "You get an honest answer",
        say: "What works today, what needs work, and what we would not do with Classifyre.",
      },
      {
        name: "We make it fit",
        say: "A connector, a detector, a rule or a setup. What helps others goes into the open source. What is only yours can stay yours.",
      },
    ],
    asking: "Asking does not commit you to anything.",
  },
  self: {
    title: "Rather look first?",
    links: [
      {
        name: "Documentation",
        say: "Installation, sign-in, masking, connections.",
        to: "docs",
      },
      {
        name: "Live showcase",
        say: "Twelve workspaces to look into, no account needed.",
        to: "showcase",
      },
      {
        name: "GitHub",
        say: "Report a bug, or ask for a feature in public.",
        to: "issues",
      },
      {
        name: "Release notes",
        say: "What changed, and what to know before an update.",
        to: "releases",
      },
    ],
  },
  faqTitle: "Before you write.",
  faq: [
    {
      q: "Can Classifyre be adapted to our company?",
      a: "Yes. Connectors and detectors are plugins, rules and roles are settings, and the code is open under Apache-2.0. Write to us about what you need, and we help you to make it fit.",
    },
    {
      q: "Is any feature locked behind a paid edition?",
      a: "No. Every capability is in the open source: SSO, roles, row filters, column masking, the SQL gateway for BI tools, Data Products, the MCP server, audit logging and the Helm chart. There is no enterprise edition.",
    },
    {
      q: "Is Classifyre available as SaaS?",
      a: "No. Classifyre runs on your own infrastructure: Docker to try it, Kubernetes or OpenShift with Helm for production. Your own team operates it, or the integrator you already work with.",
    },
    {
      q: "Can our own connectors or detectors stay private?",
      a: "Yes. You can contribute general improvements to the open-source repository, and keep integrations and business rules that are only yours in your own environment.",
    },
    {
      q: "Where do we report bugs or request features?",
      a: "Open an issue in the public GitHub repository, so others can follow and add to it. If the details are confidential, write to contact@classifyre.com.",
    },
    {
      q: "How do we report a security vulnerability?",
      a: "Please write to contact@classifyre.com with “Security” in the subject line, or report it privately on GitHub. Do not open a public issue.",
    },
  ],
};

export type SupportCopy = typeof en;

const de: SupportCopy = {
  crumb: "Support & Kontakt",
  hero: {
    title: "Passend für Ihr Unternehmen.",
    lede: "Classifyre ist Open Source und läuft auf Ihren eigenen Servern. Sagen Sie uns, was Ihr Unternehmen braucht. Die Menschen, die es entwickeln, helfen Ihnen beim Anpassen.",
    write: "Schreiben Sie uns",
    see: "Live ansehen",
    label: "Was wir anpassen",
    sceneLabel:
      "Eine Maschine fräst einen Schlüssel aus Stahl, eine Kerbe für jede Anforderung eines Unternehmens. Am Ende öffnet er das Schloss.",
    cuts: ["Systeme", "Anmeldung", "Regeln", "Server"],
    lock: "Ihr Unternehmen",
    fits: "Es passt",
    steps: [
      {
        name: "Systeme",
        say: "Datenbanken, Lakehouses, CRM, Dateiablagen, Wikis. Ihres fehlt, oder Sie haben es selbst gebaut? Sagen Sie es uns, und wir sehen uns an, wie es sich anbinden lässt.",
      },
      {
        name: "Anmeldung",
        say: "Entra ID, Active Directory, Okta oder Keycloak, mit den Gruppen, die Sie schon haben. Verschachtelte Gruppen und mehrere Verzeichnisse sind ein guter Grund zu schreiben.",
      },
      {
        name: "Regeln",
        say: "Wer was sehen darf, wie lange, und wer entscheidet. Betriebsrat, Prüfer und Ihre eigenen Begriffe geben die Regeln vor.",
      },
      {
        name: "Server",
        say: "Docker, Kubernetes oder OpenShift. In Ihrem Rechenzentrum, in Ihrem Cloud-Konto oder ganz ohne Internet.",
      },
      {
        name: "Es passt",
        say: "Sie betreiben es selbst, oder Ihr bestehender Partner tut es. Und Sie wissen, wen Sie fragen können.",
      },
    ],
  },
  write: {
    title: "Stellen Sie Ihre Nachricht zusammen.",
    lede: "Klicken Sie an, was auf Sie zutrifft. Wir sehen nichts davon, bevor Sie es abschicken.",
    groups: [
      {
        id: "role",
        name: "Ich bin",
        many: false,
        line: "Ich bin: ",
        options: [
          "Geschäftsführung oder Vorstand",
          "CIO oder CTO",
          "Leitung Daten",
          "Sicherheit oder Datenschutz",
          "Leitung eines Fachbereichs",
        ],
      },
      {
        id: "goal",
        name: "Wir möchten",
        many: true,
        line: "Wir möchten:",
        options: [
          "Teams Daten geben, die sie nutzen dürfen",
          "KI sicher Firmendaten lesen lassen",
          "Uns auf eine Prüfung vorbereiten",
          "Personendaten und Secrets finden",
          "Daten mit Partnern teilen",
          "Ein anderes Werkzeug ablösen",
        ],
      },
      {
        id: "systems",
        name: "Unsere Daten liegen in",
        many: true,
        line: "Unsere Daten liegen in:",
        options: [
          "Datenbanken",
          "Warehouse oder Lakehouse",
          "Salesforce oder anderem CRM",
          "Dateiablagen oder S3",
          "Confluence oder Jira",
          "Etwas Selbstgebautem",
        ],
      },
      {
        id: "place",
        name: "Es muss laufen",
        many: false,
        line: "Es muss laufen: ",
        options: [
          "In unserem Rechenzentrum",
          "In unserem Cloud-Konto",
          "Auf Kubernetes oder OpenShift",
          "Ohne Internet",
          "Noch nicht entschieden",
        ],
      },
    ],
    hello: "Hallo Classifyre-Team,",
    blank: "…",
    more: "Was Sie noch wissen sollten:",
    subject: "Classifyre für unser Unternehmen",
    to: "An",
    letter: "Ihre Nachricht",
    send: "Im Mailprogramm öffnen",
    copy: "Kopieren",
    copied: "Kopiert",
    or: "Oder schreiben Sie einfach an",
  },
  decide: {
    title: "Für alle, die entscheiden müssen.",
    items: [
      {
        q: "Wovon wären wir abhängig?",
        a: "Nicht von uns. Das ganze Produkt ist Open Source unter Apache 2.0, mit allen Funktionen. Es läuft auf Ihren Servern, Ihre Daten bleiben in Ihren Systemen, und den Code dürfen Sie ändern.",
      },
      {
        q: "Was müssen wir ersetzen?",
        a: "Nichts. Databricks, dbt, Snowflake, Power BI und Excel bleiben. Classifyre steht zwischen Ihren Daten und den Menschen und KI-Assistenten, die sie lesen.",
      },
      {
        q: "Wer betreibt es?",
        a: "Ihr eigenes Team oder der Integrator, dem Sie schon vertrauen. Wir beantworten deren Fragen und Ihre.",
      },
      {
        q: "Was kann es nicht?",
        a: "Auch das haben wir aufgeschrieben: was es speichert, was es nicht protokolliert und welche Zertifikate es nicht hat.",
        href: "/security",
        link: "Zur Sicherheitsseite",
      },
    ],
  },
  after: {
    title: "Was nach Ihrer Nachricht passiert.",
    steps: [
      {
        name: "Ein Mensch aus der Entwicklung liest sie",
        say: "Ihre Nachricht geht direkt an die Menschen, die den Code schreiben. Ohne Ticketnummer und ohne Callcenter.",
      },
      {
        name: "Sie bekommen eine ehrliche Antwort",
        say: "Was heute geht, was noch Arbeit braucht und was wir mit Classifyre nicht machen würden.",
      },
      {
        name: "Wir machen es passend",
        say: "Ein Konnektor, ein Detektor, eine Regel oder ein Setup. Was anderen hilft, kommt in den offenen Code. Was nur Ihnen gehört, kann bei Ihnen bleiben.",
      },
    ],
    asking: "Eine Frage verpflichtet Sie zu nichts.",
  },
  self: {
    title: "Lieber erst umsehen?",
    links: [
      {
        name: "Dokumentation",
        say: "Installation, Anmeldung, Maskierung, Verbindungen.",
        to: "docs",
      },
      {
        name: "Live-Showcase",
        say: "Zwölf Workspaces zum Hineinsehen, ohne Konto.",
        to: "showcase",
      },
      {
        name: "GitHub",
        say: "Fehler melden oder öffentlich eine Funktion vorschlagen.",
        to: "issues",
      },
      {
        name: "Release Notes",
        say: "Was sich geändert hat und was vor einem Update wichtig ist.",
        to: "releases",
      },
    ],
  },
  faqTitle: "Bevor Sie schreiben.",
  faq: [
    {
      q: "Lässt sich Classifyre an unser Unternehmen anpassen?",
      a: "Ja. Konnektoren und Detektoren sind Plugins, Regeln und Rollen sind Einstellungen, und der Code ist offen unter Apache-2.0. Schreiben Sie uns, was Sie brauchen, und wir helfen beim Anpassen.",
    },
    {
      q: "Gibt es Funktionen nur in einer kostenpflichtigen Edition?",
      a: "Nein. Alle Funktionen sind im offenen Code: SSO, Rollen, Zeilenfilter, Spaltenmaskierung, das SQL-Gateway für BI-Werkzeuge, Data Products, der MCP-Server, das Audit-Log und das Helm-Chart. Es gibt keine Enterprise-Edition.",
    },
    {
      q: "Gibt es Classifyre als SaaS?",
      a: "Nein. Classifyre läuft auf Ihrer eigenen Infrastruktur: mit Docker zum Ausprobieren, mit Helm auf Kubernetes oder OpenShift im Betrieb. Betrieben wird es von Ihrem Team oder dem Integrator, mit dem Sie schon arbeiten.",
    },
    {
      q: "Können eigene Konnektoren oder Detektoren privat bleiben?",
      a: "Ja. Allgemeine Verbesserungen können Sie zum Open-Source-Repository beitragen. Integrationen und Geschäftsregeln, die nur Sie betreffen, bleiben in Ihrer Umgebung.",
    },
    {
      q: "Wo melden wir Fehler oder Funktionswünsche?",
      a: "Als Issue im öffentlichen GitHub-Repository, damit andere mitlesen und ergänzen können. Sind die Details vertraulich, schreiben Sie an contact@classifyre.com.",
    },
    {
      q: "Wie melden wir eine Sicherheitslücke?",
      a: "Bitte schreiben Sie an contact@classifyre.com mit „Security“ im Betreff, oder melden Sie sie vertraulich auf GitHub. Bitte kein öffentliches Issue.",
    },
  ],
};

export function getSupport(locale: Locale): SupportCopy {
  return locale === "de" ? de : en;
}
