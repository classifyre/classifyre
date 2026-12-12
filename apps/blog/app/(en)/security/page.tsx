import type { Metadata } from "next";

import { Button } from "@workspace/ui/components";

import { FaqList } from "@/components/landing/faq";
import {
  DocsLink,
  Marker,
  PageHero,
  SectionHead,
  SectionShell,
} from "@/components/page-kit";
import { Reveal } from "@/components/reveal";
import {
  JsonLdScripts,
  generateBreadcrumbSchema,
  generateFaqSchema,
  siteOrigin,
} from "@/lib/seo";
import { contactEmail, docs, repoUrl, routes } from "@/lib/site";

import "../../landing.css";

const securityPolicyUrl = `${repoUrl}/blob/main/SECURITY.md`;

export const metadata: Metadata = {
  title: "Security — How Classifyre Protects Your Data",
  description:
    "How self-hosted Classifyre protects your data, what it stores on your infrastructure, how masking, row filters, offboarding, and SQL read logging work, and what Classifyre does not do.",
  alternates: {
    canonical: "/security/",
    languages: {
      en: "/security/",
      de: "/de/security/",
      "x-default": "/security/",
    },
  },
  openGraph: {
    title: "How Classifyre protects your data, and what it does not do",
    description:
      "Plain-language security overview for reviewers: self-hosted Apache-2.0 deployment, stored data, masking & row filters, offboarding windows, SQL read logging, vulnerability reporting, and certification status.",
    type: "website",
  },
};

const architectureCards: readonly {
  marker: string;
  title: string;
  body: string;
  href: string;
  label: string;
  external?: boolean;
}[] = [
  {
    marker: "Where it runs",
    title: "Self-hosted on your own infrastructure",
    body: "Classifyre is 100% Apache-2.0 open source with no enterprise edition and no multi-tenant SaaS. Run it locally with Docker (classifyre/all-in-one, 4 GB RAM minimum) or in production on Kubernetes (1.28+) and OpenShift (4.15+) via the OCI Helm chart. Reviewers can inspect every line of code.",
    href: docs.deployment,
    label: "Deployment docs",
    external: true,
  },
  {
    marker: "What it stores",
    title: "Scan findings & 24-hour query results on your infra",
    body: "Queries read tables in place without copying them first, in a short-lived DuckDB worker per query. Classifyre does store scan findings (which can include matched values) and query results (which expire after 24 hours) on your own infrastructure — never assume it stores zero customer data.",
    href: docs.dataQuery,
    label: "How queries work",
    external: true,
  },
  {
    marker: "What is recorded",
    title: "Every table read with SQL — not every read",
    body: "Every table read with SQL (workbench queries, exports, Power BI/Excel/ODBC SQL connections, Shared Datasets, and MCP AI agents) is recorded with who ran it and through which tool, alongside workspace and tenant admin changes. Reading metadata or catalog pages is not logged in the read log.",
    href: docs.access,
    label: "Access & audit docs",
    external: true,
  },
  {
    marker: "Outside AI services",
    title: "Optional — external providers receive what you send",
    body: "Built-in PII/secret packs, regex, Python, and local CPU extraction models (GLiNER2) run inside your infrastructure. External LLM or AI providers are strictly optional: if you configure one, data sent to that provider leaves your environment.",
    href: docs.aiProviders,
    label: "AI provider settings",
    external: true,
  },
];

const accessRules: readonly {
  marker: string;
  title: string;
  body: string;
}[] = [
  {
    marker: "Directory groups",
    title: "Permissions follow your identity provider",
    body: "Connect Entra ID, Active Directory, Okta, Keycloak, or OIDC/SAML directories. Grants target groups on a workspace, source, or table, and grants of unmasked access can carry an end date.",
  },
  {
    marker: "5 column masking modes",
    title: "Applied to the whole query, not only the result",
    body: "Personal and sensitive columns are masked by default — redacted (****), last four (••••1234), deterministic workspace hash (16 hex characters for joins and distinct counts), NULL, or free-text identifier removal — and secrets are hidden. Masks apply inside WHERE, JOIN, and GROUP BY, and conditions on masked columns are never sent to the source.",
  },
  {
    marker: "Fail-closed row filters",
    title: "Enforced across SQL, BI tools, exports, and MCP",
    body: "Row filters apply before any WHERE, JOIN, or GROUP BY across the Query data page, Data tabs, exports, PostgreSQL-compatible TLS SQL connections, and MCP AI agents. Direct file/URL reads (read_csv, s3://…) and table functions are blocked.",
  },
  {
    marker: "Restricted columns",
    title: "Hidden even from unmasked readers",
    body: "Columns marked Restricted stay hidden even from people with Data reader, unmasked. Only the table's (or its source's) owners and stewards see them.",
  },
  {
    marker: "Shared Datasets strict floor",
    title: "Inherited masks cannot be weakened",
    body: "A Shared Dataset is a live saved SQL query, not a copy. It inherits classifications, masks, and row filters from its source tables as a strict floor — nobody, not even a tenant admin, can make a column show more than it inherits. Underlying table owners are notified and can Block it at any time.",
  },
  {
    marker: "AI agents over MCP",
    title: "Signed-in person's token only",
    body: "When an AI agent reads rows over MCP with your token, it never reads more than you could. Agents do not have their own independent identity, and autonomous Autopilot runs do not read table rows.",
  },
];

const offboardingRows: readonly {
  action: string;
  effect: string;
  window: string;
}[] = [
  {
    action: "Disable the account in the identity server",
    effect: "Stops active SQL connections (Power BI, Excel, ODBC) and MCP tokens.",
    window: "Within 1 minute",
  },
  {
    action: "Remove the person only in your company directory",
    effect:
      "Does not stop active SQL connections immediately. Connections stop automatically even if the person never signs in again.",
    window: "No later than 30 days after last directory sign-in (adjustable)",
  },
];

const boundaries: readonly {
  title: string;
  detail: string;
}[] = [
  {
    title: "No SOC 2 or ISO 27001 certification yet",
    detail:
      "Classifyre does not currently hold a SOC 2 report or ISO 27001 certificate. Because the software is self-hosted Apache-2.0 with no multi-tenant SaaS, security teams can audit the source code and container images directly in their own environment.",
  },
  {
    title: "Table owners and stewards see original values",
    detail:
      "Workspace admins do not see unmasked values by default, and grants of unmasked access can have an end date — but a table's (or source's) owners and stewards see the table's original values, including Restricted columns.",
  },
  {
    title: "Direct database, storage, and CRM logins must be revoked",
    detail:
      "Classifyre governs only queries routed through Classifyre. Revoke direct analyst and shared BI logins on underlying databases and storage, and remember that Classifyre's rules do not change what people see directly inside Salesforce or other CRMs.",
  },
  {
    title: "Not every read is logged — only SQL table reads",
    detail:
      "The read log records every table read with SQL (queries, exports, SQL connections, Shared Datasets, and MCP row reads), along with admin/policy changes. Viewing metadata or catalog screens is not recorded in the read log.",
  },
  {
    title: "First-scan timing on newly discovered Skipped assets",
    detail:
      "Newly discovered Skipped assets can be queried before their first content scan; findings-driven column masks apply once an asset has been scanned, while steward and explicit column policies apply immediately.",
  },
  {
    title: "Self-hosting does not eliminate infrastructure risk",
    detail:
      "Running Classifyre inside your own cluster keeps source credentials out of a third-party SaaS, but securing host infrastructure, network boundaries, TLS certificates, and Kubernetes/database access remains your team's responsibility.",
  },
];

const securityFaq: readonly { q: string; a: string }[] = [
  {
    q: "Does Classifyre store any customer data?",
    a: "Yes, on your own infrastructure. Classifyre reads tables in place without copying whole tables, but it stores scan findings (which can include the matched values a detector found) and query results (which expire after 24 hours) inside your deployment's database and storage. Never assume Classifyre stores zero customer data.",
  },
  {
    q: "How quickly is access revoked when someone leaves the company?",
    a: "It depends on where you disable them. Disabling the user in the identity server stops SQL connections and MCP tokens within a minute. Removing them only in your company directory does not end active SQL connections immediately — they stop no later than 30 days (adjustable) after the person's last sign-in through the directory, even if they never sign in again.",
  },
  {
    q: "Does Classifyre have SOC 2 or ISO 27001 certification?",
    a: "No. Classifyre does not currently hold SOC 2 or ISO 27001 certification. Classifyre is self-hosted Apache-2.0 open-source software (never multi-tenant SaaS), so your security team can review the full source code and deploy it inside your own certified environment.",
  },
  {
    q: "Is every read recorded in the audit log?",
    a: "No — only table rows read with SQL are recorded in the read log (including queries, exports, SQL connections such as Power BI and Excel, Shared Datasets, and MCP row reads), along with workspace and tenant admin changes. Metadata views are not recorded in the read log.",
  },
  {
    q: "How do I report a security vulnerability?",
    a: "Please email contact@classifyre.com with “Security” in the subject line instead of opening a public GitHub issue. See SECURITY.md in the GitHub repository for supported versions, expected response time (2 business days), and coordinated disclosure details.",
  },
];

export default function SecurityPage() {
  const siteUrl = siteOrigin();

  return (
    <>
      <JsonLdScripts
        schemas={[
          generateBreadcrumbSchema(siteUrl, [
            { name: "Classifyre", path: "/" },
            { name: "Security", path: "/security/" },
          ]),
          {
            "@context": "https://schema.org",
            "@type": "WebPage",
            "@id": `${siteUrl}/security/#webpage`,
            url: `${siteUrl}/security/`,
            name: "How Classifyre protects your data, and what it does not do",
            description:
              "Security architecture, stored data, masking, offboarding windows, SQL read logging, vulnerability reporting, and explicit boundaries of self-hosted Classifyre.",
            inLanguage: "en",
          },
          generateFaqSchema(securityFaq),
        ]}
      />

      <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 sm:px-6 lg:px-8">
        <PageHero
          eyebrow="Security & Trust"
          title={
            <>
              How Classifyre protects your data,{" "}
              <span className="inline-block bg-accent px-[0.12em] text-black">
                and what it does not do.
              </span>
            </>
          }
          lede={
            <>
              A plain-language security brief for CISOs, DPOs, and platform
              reviewers: where Classifyre runs, what it stores on your
              infrastructure, how access and offboarding work, what is logged,
              and where the boundaries are.
            </>
          }
          actions={
            <>
              <Button
                asChild
                size="lg"
                className="border-2 border-accent bg-accent font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-black hover:bg-accent/90"
              >
                <a href={securityPolicyUrl} target="_blank" rel="noreferrer">
                  Read SECURITY.md
                </a>
              </Button>
              <Button
                asChild
                size="lg"
                variant="ghost"
                className="border-2 border-white/35 bg-white/10 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-white hover:border-accent hover:bg-white/15 hover:text-accent"
              >
                <a
                  href={`mailto:${contactEmail}?subject=${encodeURIComponent("Security")}`}
                >
                  Report a vulnerability
                </a>
              </Button>
            </>
          }
          aside={
            <div className="flex flex-col gap-3">
              <div className="border-2 border-white/20 bg-white/[0.04] p-5">
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-white/50">
                  Deployment model
                </p>
                <p className="mt-2 text-sm leading-6 text-white/85">
                  100% Apache-2.0 · Self-hosted on your own infrastructure ·
                  Never multi-tenant SaaS
                </p>
              </div>
              <div className="border-2 border-white/20 bg-white/[0.04] p-5">
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-white/50">
                  Certifications
                </p>
                <p className="mt-2 text-sm leading-6 text-white/85">
                  No SOC 2 or ISO 27001 certification yet. Full source code is
                  publicly auditable on GitHub.
                </p>
              </div>
            </div>
          }
        />

        {/* ── Architecture, storage, logging & external AI ─────────────── */}
        <section aria-labelledby="security-basics-title">
          <SectionShell tone="plain">
            <div className="space-y-8">
              <SectionHead
                id="security-basics-title"
                marker="01 · Architecture & stored data"
                title="Where it runs, what it stores, and what it records"
                lede="Only verified behaviour of the self-hosted product — no vague zero-data promises."
              />
              <div className="grid gap-4 md:grid-cols-2">
                {architectureCards.map((item, index) => (
                  <Reveal
                    key={item.marker}
                    delayMs={index * 60}
                    className="h-full"
                  >
                    <div className="flex h-full flex-col items-start gap-3 border-2 border-border bg-background p-6 shadow-[6px_6px_0_var(--color-border)]">
                      <Marker label={item.marker} />
                      <h3 className="font-sans text-lg font-bold leading-snug text-foreground">
                        {item.title}
                      </h3>
                      <p className="text-sm leading-6 text-muted-foreground">
                        {item.body}
                      </p>
                      <a
                        href={item.href}
                        {...(item.external
                          ? { target: "_blank", rel: "noreferrer" }
                          : null)}
                        className="mt-auto pt-2 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-accent-ink hover:underline dark:text-accent"
                      >
                        {item.label} →
                      </a>
                    </div>
                  </Reveal>
                ))}
              </div>
            </div>
          </SectionShell>
        </section>

        {/* ── Who sees what ────────────────────────────────────────────── */}
        <section aria-labelledby="who-sees-what-title">
          <SectionShell tone="plain">
            <div className="space-y-8">
              <SectionHead
                id="who-sees-what-title"
                marker="02 · Access control & masking"
                title="Who sees what"
                lede="Directory groups, five column masking modes, fail-closed row filters, Restricted columns, and strict-floor Shared Datasets."
              />
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {accessRules.map((rule, index) => (
                  <Reveal
                    key={rule.marker}
                    delayMs={index * 50}
                    className="h-full"
                  >
                    <div className="flex h-full flex-col items-start gap-3 border-2 border-border bg-background p-6">
                      <Marker label={rule.marker} />
                      <h3 className="font-sans text-base font-bold leading-snug text-foreground">
                        {rule.title}
                      </h3>
                      <p className="text-sm leading-6 text-muted-foreground">
                        {rule.body}
                      </p>
                    </div>
                  </Reveal>
                ))}
              </div>
            </div>
          </SectionShell>
        </section>

        {/* ── Offboarding windows & vulnerability disclosure ───────────── */}
        <section aria-labelledby="offboarding-title">
          <SectionShell tone="signal" fullWidth className="bg-black">
            <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-12">
              <div className="space-y-6 lg:col-span-7">
                <div className="space-y-3">
                  <Marker label="03 · Offboarding" />
                  <h2
                    id="offboarding-title"
                    className="font-hero text-[clamp(2.1rem,4.6vw,3.4rem)] uppercase leading-[0.92] tracking-[0.01em] text-white"
                  >
                    When someone leaves — two exact windows.
                  </h2>
                  <p className="max-w-2xl text-sm leading-6 text-white/75">
                    We do not promise instant revocation on directory-only
                    changes. Know which action stops access within a minute and
                    which enforces the automatic ceiling:
                  </p>
                </div>

                <div className="overflow-x-auto border-2 border-white/25">
                  <table className="w-full min-w-[30rem] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b-2 border-white/25 bg-white/[0.06]">
                        <th
                          scope="col"
                          className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white/70"
                        >
                          Action taken
                        </th>
                        <th
                          scope="col"
                          className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white/70"
                        >
                          Effect
                        </th>
                        <th
                          scope="col"
                          className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-accent"
                        >
                          Time window
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {offboardingRows.map((row) => (
                        <tr
                          key={row.action}
                          className="border-b border-white/15 last:border-b-0 align-top"
                        >
                          <td className="px-4 py-4 font-semibold text-white">
                            {row.action}
                          </td>
                          <td className="px-4 py-4 leading-6 text-white/75">
                            {row.effect}
                          </td>
                          <td className="px-4 py-4 font-mono text-xs font-bold text-accent">
                            {row.window}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <DocsLink href={docs.sqlConnections} tone="signal">
                  SQL connections &amp; revocation docs
                </DocsLink>
              </div>

              <div className="flex flex-col justify-between gap-6 border-2 border-white/25 bg-white/[0.04] p-6 sm:p-8 lg:col-span-5">
                <div className="space-y-4">
                  <Marker label="04 · Vulnerability reporting" />
                  <h3 className="font-sans text-xl font-bold text-white">
                    Report security issues privately
                  </h3>
                  <p className="text-sm leading-6 text-white/75">
                    Do not open a public GitHub issue for security
                    vulnerabilities. Email our engineering team directly with{" "}
                    <strong className="text-white">“Security”</strong> in the
                    subject line. We aim to acknowledge reports within{" "}
                    <strong className="text-white">2 business days</strong> and
                    coordinate fixes and release notes responsibly.
                  </p>
                  <p className="text-sm leading-6 text-white/75">
                    Full policy, supported versions, and disclosure guidelines
                    live in{" "}
                    <a
                      href={securityPolicyUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-accent underline decoration-accent decoration-2 underline-offset-2 hover:text-white"
                    >
                      SECURITY.md
                    </a>
                    .
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 border-t border-white/15 pt-6">
                  <Button
                    asChild
                    size="lg"
                    className="border-2 border-accent bg-accent font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-black hover:bg-accent/90"
                  >
                    <a
                      href={`mailto:${contactEmail}?subject=${encodeURIComponent("Security")}`}
                    >
                      {contactEmail}
                    </a>
                  </Button>
                  <DocsLink href={securityPolicyUrl} tone="signal">
                    SECURITY.md on GitHub
                  </DocsLink>
                </div>
              </div>
            </div>
          </SectionShell>
        </section>

        {/* ── Honest boundaries & certifications ───────────────────────── */}
        <section aria-labelledby="boundaries-title">
          <SectionShell tone="plain">
            <div className="space-y-8">
              <SectionHead
                id="boundaries-title"
                marker="05 · What Classifyre does not do"
                title="Explicit boundaries & certification status"
                lede="Saying plainly what Classifyre does not cover saves security teams hours of guesswork."
              />
              <div className="grid gap-4 md:grid-cols-2">
                {boundaries.map((item, index) => (
                  <Reveal
                    key={item.title}
                    delayMs={index * 50}
                    className="h-full"
                  >
                    <div className="flex h-full flex-col gap-2.5 border-2 border-border bg-background p-6">
                      <h3 className="font-sans text-base font-bold leading-snug text-foreground">
                        {item.title}
                      </h3>
                      <p className="text-sm leading-6 text-muted-foreground">
                        {item.detail}
                      </p>
                    </div>
                  </Reveal>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-4 border-t-2 border-border pt-6 text-sm text-muted-foreground">
                <span>Questions from a security or DPO review?</span>
                <a
                  href={`${routes.support}/`}
                  className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-accent-ink hover:underline dark:text-accent"
                >
                  Talk to an engineer →
                </a>
                <a
                  href={`${routes.privacy}/`}
                  className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-accent-ink hover:underline dark:text-accent"
                >
                  Website privacy policy →
                </a>
              </div>
            </div>
          </SectionShell>
        </section>

        {/* ── Security FAQ ─────────────────────────────────────────────── */}
        <FaqList
          id="security-faq-title"
          mark="Security FAQ"
          title="Common security review questions."
          items={securityFaq}
          locale="en"
        />
      </main>
    </>
  );
}
