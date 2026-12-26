import { localized } from "@site/src/content/localized";
import de from "@site/src/content/texts/de/security.json";
import es from "@site/src/content/texts/es/security.json";
import it from "@site/src/content/texts/it/security.json";
import fr from "@site/src/content/texts/fr/security.json";
import sv from "@site/src/content/texts/sv/security.json";
import pl from "@site/src/content/texts/pl/security.json";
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

export const en: SecurityCopy = {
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

export const getSecurity = localized<SecurityCopy>(en, {
  de,
  es,
  it,
  fr,
  sv,
  pl,
});
