import type { Locale } from "@site/src/lib/locale";
import type { SafeLabels } from "@site/src/components/poster/safe-scene";
import { docs } from "@site/src/lib/site";

/**
 * The words of /security/. Everything here is what the documentation says;
 * change them together. The limits are as important as the promises.
 */

interface Point {
  title: string;
  body: string;
  href?: string;
  link?: string;
}

export interface SecurityCopy {
  crumb: string;
  pageName: string;
  pageDescription: string;
  hero: {
    title: string;
    lede: string;
    policy: string;
    report: string;
    label: string;
    sceneLabel: string;
    safe: SafeLabels;
    steps: readonly { name: string; say: string; href: string; link: string }[];
  };
  rules: { title: string; lede: string; items: readonly Point[] };
  leaving: {
    title: string;
    lede: string;
    ways: readonly { time: string; action: string; effect: string }[];
    link: string;
  };
  limits: { title: string; lede: string; items: readonly Point[] };
  check: { title: string; lede: string; items: readonly Point[] };
  tell: {
    title: string;
    body: string;
    mail: string;
    github: string;
    policy: string;
  };
  talk: { title: string; cta: string; privacy: string };
  faqTitle: string;
  faq: readonly { q: string; a: string }[];
}

const verify = "https://docs.classifyre.com/deployment/verify-a-release/";
const leaving =
  "https://docs.classifyre.com/access/operations/#when-someone-leaves-the-directory";

const en: SecurityCopy = {
  crumb: "Security",
  pageName: "How Classifyre protects your data, and what it does not do",
  pageDescription:
    "Where self-hosted Classifyre runs, what it stores, who sees what, what it logs, how access ends, and what it does not do.",
  hero: {
    title: "How Classifyre protects your data, and what it does not do.",
    lede: "For CISOs, data protection officers and everybody who has to check it. In plain words, with the limits.",
    policy: "Read SECURITY.md",
    report: "Report a vulnerability",
    label: "Look into the safe",
    sceneLabel:
      "A steel safe: where it stands, what lies in it, what a card lets its owner see, what it writes down, and what happens to the card of somebody who has left.",
    safe: {
      place: "Your own servers",
      stored: ["Findings", "Results, 24 hours", "Logins, encrypted"],
      outside: "Your tables",
      column: "IBAN",
      cards: [
        { who: "Analyst", sees: "••••1234" },
        { who: "Owner", sees: "AT61 1904 1234", full: true },
      ],
      log: [
        ["Anna", "Orders", "Power BI"],
        ["Tom", "Payroll", "Export"],
        ["Lena", "Tickets", "AI, MCP"],
      ],
      left: { who: "Max", stamp: "Left", sees: "No access" },
    },
    steps: [
      {
        name: "Place",
        say: "On your own servers, with Docker, Kubernetes or OpenShift. There is no Classifyre cloud, and every line of code is open for your reviewers.",
        href: docs.deployment,
        link: "Deployment guide",
      },
      {
        name: "Inside",
        say: "Your tables stay where they are. Classifyre keeps what a scan found, which can include the values themselves, and query results for 24 hours.",
        href: docs.dataQuery,
        link: "How queries work",
      },
      {
        name: "Access",
        say: "The same query, two people: the analyst gets the mask, the owner of the table the original.",
        href: docs.access,
        link: "Access and roles",
      },
      {
        name: "Log",
        say: "Every table read with SQL: who, which table, and with which tool. Looking at the catalog is not written down.",
        href: docs.access,
        link: "The read log",
      },
      {
        name: "Leaving",
        say: "Disable the account in the identity server, and open connections stop within a minute.",
        href: leaving,
        link: "Off-boarding guide",
      },
    ],
  },
  rules: {
    title: "Six rules nobody gets around.",
    lede: "They hold in the app, in Power BI and Excel, in exports and for AI.",
    items: [
      {
        title: "Your groups decide",
        body: "Entra ID, Active Directory, Okta, Keycloak, OIDC or SAML. Access is given to groups, for a workspace, a source or a single table. Access to unmasked values can have an end date.",
      },
      {
        title: "Masked inside the query",
        body: "Personal and sensitive columns are masked by default, secrets are hidden. The mask already counts in WHERE, JOIN and GROUP BY, so nobody can guess a value by filtering for it. There are five masks, from **** to a hash that still joins.",
      },
      {
        title: "No rule, no rows",
        body: "Row filters come before everything else in a query. If one cannot be applied, the query is refused. Reading files or addresses directly in SQL is blocked.",
      },
      {
        title: "Restricted means restricted",
        body: "A restricted column stays hidden even from people who may read unmasked data. Only the owners and stewards of the table or its source see it.",
      },
      {
        title: "A Data Product never shows more",
        body: "It takes over the masks, filters and blocks of the tables it is made from. Nobody can loosen them, not even a tenant admin. The owner of a table can block reads at any time.",
      },
      {
        title: "AI reads as a person",
        body: "Claude, ChatGPT or Copilot read over MCP with the token of somebody who signed in, and never see more than that person. Agents that run by themselves do not read table rows.",
      },
    ],
  },
  leaving: {
    title: "When someone leaves.",
    lede: "It depends on where you remove them. Both are exact, and neither depends on that person signing in again.",
    ways: [
      {
        time: "1 minute",
        action: "Disabled in the identity server",
        effect:
          "Power BI, Excel, ODBC and AI connections of that person stop. Use this when it is urgent.",
      },
      {
        time: "30 days",
        action: "Removed only in your company directory",
        effect:
          "Open connections go on at first. They stop at the latest 30 days after the last sign-in through the directory. You can set a shorter time.",
      },
    ],
    link: "Off-boarding step by step",
  },
  limits: {
    title: "What it does not do.",
    lede: "Better you read it here than find out later.",
    items: [
      {
        title: "No certificates yet",
        body: "Classifyre has no SOC 2 report and no ISO 27001 certificate. You can check the code and the images yourselves, and run it in your own certified environment.",
      },
      {
        title: "It does not stop direct logins",
        body: "The rules hold for everything that goes through Classifyre. Whoever has a login to the database, the storage or Salesforce sees what that login allows. Take those logins away.",
      },
      {
        title: "Owners see the originals",
        body: "Workspace admins do not see unmasked values by default. The owners and stewards of a table do, restricted columns included.",
      },
      {
        title: "Not every look is logged",
        body: "Reads of table rows with SQL are, and changes by admins. Opening a page of the catalog is not.",
      },
      {
        title: "A new table has no findings yet",
        body: "Until its first scan, only the masks that somebody set by hand hold. Masks that follow from findings come with the scan.",
      },
      {
        title: "Outside AI gets what you send it",
        body: "Detection works without it, on your own processors. If you connect an outside AI provider, the data sent there leaves your environment.",
        href: docs.aiProviders,
        link: "AI provider settings",
      },
      {
        title: "Your servers stay your job",
        body: "Hosts, network, certificates, Kubernetes and the database behind Classifyre have to be secured by your team.",
      },
    ],
  },
  check: {
    title: "Do not trust us. Check.",
    lede: "Each release can be checked before you install it.",
    items: [
      {
        title: "Signed",
        body: "Our images and the Helm chart are signed with Cosign. One command shows that nobody has replaced them.",
      },
      {
        title: "Listed",
        body: "Every release has a list of all packages in each image, as an SPDX file for your scanner.",
      },
      {
        title: "Watched",
        body: "Every night the latest release is checked against newly published vulnerabilities.",
        href: verify,
        link: "Verify a release",
      },
    ],
  },
  tell: {
    title: "Found a hole? Tell us first.",
    body: "Please do not open a public issue. Write with “Security” in the subject line, or report it privately on GitHub. We aim to confirm within 2 business days, and agree with you when it is published.",
    mail: "Write to us",
    github: "Report on GitHub",
    policy: "Supported versions and the full policy: SECURITY.md",
  },
  talk: {
    title: "Questions from your security review?",
    cta: "Ask the developers",
    privacy: "Privacy policy of this website",
  },
  faqTitle: "Questions from security reviews.",
  faq: [
    {
      q: "Does Classifyre store any customer data?",
      a: "Yes, on your own infrastructure. Classifyre reads tables in place without copying whole tables, but it stores scan findings, which can include the matched values a detector found, and query results, which expire after 24 hours, in the database and storage of your deployment.",
    },
    {
      q: "How quickly is access revoked when someone leaves the company?",
      a: "Disabling the user in the identity server stops SQL connections and MCP tokens within a minute. Removing them only in your company directory does not end active SQL connections immediately: they stop no later than 30 days (adjustable) after the person's last sign-in through the directory, even if they never sign in again.",
    },
    {
      q: "Does Classifyre have SOC 2 or ISO 27001 certification?",
      a: "No. Classifyre does not currently hold SOC 2 or ISO 27001 certification. It is self-hosted open-source software under Apache-2.0 and never multi-tenant SaaS, so your security team can review the full source code and run it in your own certified environment.",
    },
    {
      q: "Is every read recorded in the audit log?",
      a: "No. Table rows read with SQL are recorded, including queries, exports, SQL connections such as Power BI and Excel, Data Products, and reads over MCP, along with changes by workspace and tenant admins. Views of metadata are not recorded in the read log.",
    },
    {
      q: "Can we verify that an image is really yours?",
      a: "Yes. The container images and the Helm chart are signed with Cosign, and every release has a list of the packages in each image as an SPDX file. The documentation has the commands to check both. Keycloak and PostgreSQL images come from their own projects and are not covered by our signature.",
    },
    {
      q: "How do I report a security vulnerability?",
      a: "Write to contact@classifyre.com with “Security” in the subject line or report it privately on GitHub instead of opening a public issue. SECURITY.md in the repository has the supported versions, the expected response time of 2 business days, and how disclosure is coordinated.",
    },
  ],
};

const de: SecurityCopy = {
  crumb: "Sicherheit",
  pageName: "Wie Classifyre Ihre Daten schützt, und was es nicht tut",
  pageDescription:
    "Wo selbst gehostetes Classifyre läuft, was es speichert, wer was sieht, was es protokolliert, wie Zugriff endet und was es nicht tut.",
  hero: {
    title: "Wie Classifyre Ihre Daten schützt, und was es nicht tut.",
    lede: "Für CISOs, Datenschutzbeauftragte und alle, die es prüfen müssen. In klaren Worten, mit den Grenzen.",
    policy: "SECURITY.md lesen",
    report: "Schwachstelle melden",
    label: "Blick in den Tresor",
    sceneLabel:
      "Ein Tresor aus Stahl: wo er steht, was darin liegt, was eine Karte ihren Besitzer sehen lässt, was er aufschreibt und was mit der Karte von jemandem passiert, der gegangen ist.",
    safe: {
      place: "Ihre eigenen Server",
      stored: ["Funde", "Ergebnisse, 24 Std.", "Logins, verschlüsselt"],
      outside: "Ihre Tabellen",
      column: "IBAN",
      cards: [
        { who: "Analyse", sees: "••••1234" },
        { who: "Owner", sees: "AT61 1904 1234", full: true },
      ],
      log: [
        ["Anna", "Bestellungen", "Power BI"],
        ["Tom", "Gehälter", "Export"],
        ["Lena", "Tickets", "KI, MCP"],
      ],
      left: { who: "Max", stamp: "Weg", sees: "Kein Zugriff" },
    },
    steps: [
      {
        name: "Ort",
        say: "Mit Docker, Kubernetes oder OpenShift. Es gibt keine Classifyre-Cloud, und der ganze Code ist für Ihre Prüfer offen.",
        href: docs.deployment,
        link: "Installationsanleitung",
      },
      {
        name: "Inhalt",
        say: "Ihre Tabellen bleiben, wo sie sind. Classifyre speichert Funde, auch mit Werten, und Abfrageergebnisse für 24 Stunden.",
        href: docs.dataQuery,
        link: "So funktionieren Abfragen",
      },
      {
        name: "Zugriff",
        say: "Dieselbe Abfrage, zwei Personen: In der Analyse sieht man die Maske, als Owner der Tabelle das Original.",
        href: docs.access,
        link: "Zugriff und Rollen",
      },
      {
        name: "Protokoll",
        say: "Jedes Lesen einer Tabelle per SQL: wer, was und womit. Ein Blick in den Katalog wird nicht aufgeschrieben.",
        href: docs.access,
        link: "Das Leseprotokoll",
      },
      {
        name: "Austritt",
        say: "Konto im Identity-Server deaktivieren, und offene Verbindungen enden innerhalb einer Minute.",
        href: leaving,
        link: "Anleitung zum Offboarding",
      },
    ],
  },
  rules: {
    title: "Sechs Regeln, an denen niemand vorbeikommt.",
    lede: "Sie gelten in der App, in Power BI und Excel, in Exporten und für KI.",
    items: [
      {
        title: "Ihre Gruppen entscheiden",
        body: "Entra ID, Active Directory, Okta, Keycloak, OIDC oder SAML. Zugriff bekommen Gruppen, für einen Workspace, eine Quelle oder eine einzelne Tabelle. Zugriff auf unmaskierte Werte lässt sich befristen.",
      },
      {
        title: "Maskiert in der Abfrage",
        body: "Personenbezogene und sensible Spalten sind von Anfang an maskiert, Secrets ausgeblendet. Die Maske gilt schon in WHERE, JOIN und GROUP BY, so kann niemand einen Wert durch Filtern erraten. Es gibt fünf Masken, von **** bis zum Hash, der sich noch joinen lässt.",
      },
      {
        title: "Keine Regel, keine Zeilen",
        body: "Zeilenfilter kommen in einer Abfrage vor allem anderen. Lässt sich einer nicht anwenden, wird die Abfrage abgelehnt. Dateien oder Adressen direkt in SQL zu lesen ist gesperrt.",
      },
      {
        title: "Restricted heißt gesperrt",
        body: "Eine Restricted-Spalte bleibt auch für Personen verborgen, die unmaskierte Daten lesen dürfen. Nur Owner und Stewards der Tabelle oder ihrer Quelle sehen sie.",
      },
      {
        title: "Ein Data Product zeigt nie mehr",
        body: "Es übernimmt Masken, Filter und Sperren der Tabellen, aus denen es entsteht. Niemand kann sie lockern, auch kein Mandanten-Admin. Der Owner einer Tabelle kann das Lesen jederzeit sperren.",
      },
      {
        title: "KI liest als Person",
        body: "Claude, ChatGPT oder Copilot lesen über MCP mit dem Token einer angemeldeten Person und sehen nie mehr als sie. Agenten, die von selbst laufen, lesen keine Tabellenzeilen.",
      },
    ],
  },
  leaving: {
    title: "Wenn jemand geht.",
    lede: "Es kommt darauf an, wo Sie die Person entfernen. Beide Fristen sind genau, und keine hängt davon ab, dass sie sich noch einmal anmeldet.",
    ways: [
      {
        time: "1 Minute",
        action: "Im Identity-Server deaktiviert",
        effect:
          "Verbindungen dieser Person aus Power BI, Excel, ODBC und KI enden. Der richtige Weg, wenn es eilt.",
      },
      {
        time: "30 Tage",
        action: "Nur im Firmenverzeichnis entfernt",
        effect:
          "Offene Verbindungen laufen zunächst weiter. Sie enden spätestens 30 Tage nach der letzten Anmeldung über das Verzeichnis. Die Frist lässt sich verkürzen.",
      },
    ],
    link: "Offboarding Schritt für Schritt",
  },
  limits: {
    title: "Was es nicht tut.",
    lede: "Besser, Sie lesen es hier, als dass Sie es später merken.",
    items: [
      {
        title: "Noch keine Zertifikate",
        body: "Classifyre hat keinen SOC-2-Bericht und kein ISO-27001-Zertifikat. Code und Images können Sie selbst prüfen und in Ihrer eigenen zertifizierten Umgebung betreiben.",
      },
      {
        title: "Direkte Logins hält es nicht auf",
        body: "Die Regeln gelten für alles, was über Classifyre läuft. Wer einen Login zur Datenbank, zum Speicher oder zu Salesforce hat, sieht, was dieser Login erlaubt. Entziehen Sie diese Logins.",
      },
      {
        title: "Owner sehen die Originale",
        body: "Workspace-Admins sehen von Haus aus keine unmaskierten Werte. Owner und Stewards einer Tabelle schon, auch in Restricted-Spalten.",
      },
      {
        title: "Nicht jeder Blick wird protokolliert",
        body: "Das Lesen von Tabellenzeilen per SQL schon, ebenso Änderungen durch Admins. Das Öffnen einer Katalogseite nicht.",
      },
      {
        title: "Eine neue Tabelle hat noch keine Funde",
        body: "Bis zum ersten Scan gelten nur die Masken, die jemand von Hand gesetzt hat. Masken aus Funden kommen mit dem Scan.",
      },
      {
        title: "Externe KI bekommt, was Sie ihr schicken",
        body: "Die Erkennung funktioniert ohne sie, auf Ihren eigenen Prozessoren. Binden Sie einen externen KI-Anbieter an, verlassen die dorthin gesendeten Daten Ihre Umgebung.",
        href: docs.aiProviders,
        link: "KI-Anbieter einstellen",
      },
      {
        title: "Ihre Server bleiben Ihre Aufgabe",
        body: "Hosts, Netz, Zertifikate, Kubernetes und die Datenbank hinter Classifyre muss Ihr Team absichern.",
      },
    ],
  },
  check: {
    title: "Nicht glauben. Prüfen.",
    lede: "Jede Version lässt sich vor der Installation prüfen.",
    items: [
      {
        title: "Signiert",
        body: "Unsere Images und das Helm-Chart sind mit Cosign signiert. Ein Befehl zeigt, dass sie niemand ausgetauscht hat.",
      },
      {
        title: "Aufgelistet",
        body: "Zu jeder Version gibt es eine Liste aller Pakete in jedem Image, als SPDX-Datei für Ihren Scanner.",
      },
      {
        title: "Beobachtet",
        body: "Jede Nacht wird die neueste Version mit neu bekannten Schwachstellen abgeglichen.",
        href: verify,
        link: "Eine Version prüfen",
      },
    ],
  },
  tell: {
    title: "Lücke gefunden? Sagen Sie es uns zuerst.",
    body: "Bitte kein öffentliches Issue. Schreiben Sie mit „Security“ im Betreff, oder melden Sie es vertraulich auf GitHub. Wir wollen innerhalb von 2 Werktagen bestätigen und stimmen mit Ihnen ab, wann es veröffentlicht wird.",
    mail: "Schreiben Sie uns",
    github: "Auf GitHub melden",
    policy: "Unterstützte Versionen und alle Regeln: SECURITY.md",
  },
  talk: {
    title: "Fragen aus Ihrer Sicherheitsprüfung?",
    cta: "Die Entwickler fragen",
    privacy: "Datenschutzerklärung dieser Website",
  },
  faqTitle: "Fragen aus Sicherheitsprüfungen.",
  faq: [
    {
      q: "Speichert Classifyre Kundendaten?",
      a: "Ja, auf Ihrer eigenen Infrastruktur. Classifyre liest Tabellen an der Quelle, ohne sie ganz zu kopieren. Es speichert aber Funde, die erkannte Werte enthalten können, und Abfrageergebnisse, die nach 24 Stunden ablaufen, in Datenbank und Speicher Ihrer Installation.",
    },
    {
      q: "Wie schnell endet der Zugriff, wenn jemand das Unternehmen verlässt?",
      a: "Das Deaktivieren im Identity-Server stoppt SQL-Verbindungen und MCP-Tokens innerhalb einer Minute. Das bloße Entfernen im Firmenverzeichnis beendet offene SQL-Verbindungen nicht sofort: Sie enden spätestens 30 Tage (anpassbar) nach der letzten Anmeldung über das Verzeichnis, auch ohne erneute Anmeldung.",
    },
    {
      q: "Hat Classifyre eine SOC-2- oder ISO-27001-Zertifizierung?",
      a: "Nein. Classifyre besitzt derzeit weder eine SOC-2- noch eine ISO-27001-Zertifizierung. Es ist selbst gehostete Open-Source-Software unter Apache-2.0 und niemals Multi-Tenant-SaaS. Ihr Sicherheitsteam kann den gesamten Quellcode prüfen und es in Ihrer eigenen zertifizierten Umgebung betreiben.",
    },
    {
      q: "Wird jeder Lesezugriff protokolliert?",
      a: "Nein. Protokolliert wird das Lesen von Tabellenzeilen per SQL, also Abfragen, Exporte, SQL-Verbindungen wie Power BI und Excel, Data Products und Lesen über MCP, sowie Änderungen durch Workspace- und Mandanten-Admins. Ansichten von Metadaten stehen nicht im Leseprotokoll.",
    },
    {
      q: "Können wir prüfen, ob ein Image wirklich von Ihnen ist?",
      a: "Ja. Die Container-Images und das Helm-Chart sind mit Cosign signiert, und zu jeder Version gibt es eine Liste der Pakete in jedem Image als SPDX-Datei. Die Befehle dafür stehen in der Dokumentation. Images von Keycloak und PostgreSQL stammen aus deren eigenen Projekten und sind von unserer Signatur nicht erfasst.",
    },
    {
      q: "Wie melde ich eine Sicherheitslücke?",
      a: "Schreiben Sie an contact@classifyre.com mit „Security“ im Betreff, oder melden Sie sie vertraulich auf GitHub, statt ein öffentliches Issue zu eröffnen. In der SECURITY.md im Repository stehen die unterstützten Versionen, die erwartete Rückmeldezeit von 2 Werktagen und der Ablauf der Veröffentlichung.",
    },
  ],
};

export function getSecurity(locale: Locale): SecurityCopy {
  return locale === "de" ? de : en;
}
