import { localized } from "@site/src/content/localized";
import de from "@site/src/content/texts/de/support.json";
import es from "@site/src/content/texts/es/support.json";
import it from "@site/src/content/texts/it/support.json";
import fr from "@site/src/content/texts/fr/support.json";
import sv from "@site/src/content/texts/sv/support.json";
import pl from "@site/src/content/texts/pl/support.json";

/**
 * The words of /support/: for companies that want Classifyre to fit them.
 * No prices, plans or promises about time: nothing is for sale here yet.
 */

export const en = {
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

export const getSupport = localized<SupportCopy>(en, {
  de,
  es,
  it,
  fr,
  sv,
  pl,
});
