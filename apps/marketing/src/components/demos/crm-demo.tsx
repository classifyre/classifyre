import { cn } from "@workspace/ui/lib/utils";

import type { Locale } from "@site/src/lib/locale";
import {
  Caret,
  DemoFrame,
  PressButton,
  step,
  typed,
  typedEnd,
  useTimeline,
} from "@site/src/components/demos/timeline";

/**
 * One question over live Salesforce, asked by two people: the analyst gets
 * every region with personal data masked, the account executive gets their
 * own region in clear. Then the read is recorded.
 *
 * The rows and masks are what the Quillmere workspace answered
 * (development/quillmere-payroll, check D1 compares them), so change both
 * together: the hashes are the product's own, not stand-ins.
 */

const SQL = [
  "SELECT a.Name, c.Email, c.Phone, c.Region__c",
  "FROM salesforce.objects.contact c",
  "JOIN salesforce.objects.account a ON a.Id = c.AccountId",
  "WHERE c.Customer_Ref__c < 'QM-1005' AND c.Title = 'Payroll Manager'",
  "ORDER BY c.Customer_Ref__c;",
];
const KEYWORDS = /(\b(?:SELECT|FROM|JOIN|ON|WHERE|AND|ORDER BY)\b)/;

type Row = readonly [
  company: string,
  email: string,
  phone: string,
  region: string,
];

const MASKED: readonly Row[] = [
  ["Alder Point Clinics", "a6ea9fa88a4eeee4", "••••0180", "West"],
  ["Bramble Point Clinics", "a1078be39c10ef43", "••••0155", "Central"],
  ["Cinder Point Clinics", "66beaf1db5093c3a", "••••0127", "East"],
  ["Dovetail Point Clinics", "b93baf706e583f0c", "••••0145", "UK"],
];
const CLEAR: readonly Row[] = [
  [
    "Alder Point Clinics",
    "jordan.pryce@alderpointclinics.example.com",
    "(415) 555-0180",
    "West",
  ],
];

const L = {
  en: {
    title: "Query data · live Salesforce",
    run: "Run",
    readers: [
      {
        who: "Nora · revenue operations",
        sees: "Every region · personal data masked",
      },
      { who: "Caleb · account executive", sees: "West only · in clear" },
    ],
    head: ["Company", "Email", "Phone", "Region"],
    log: "Recorded · Nora and Caleb read contact and account · SQL",
  },
  de: {
    title: "Daten abfragen · Salesforce live",
    run: "Ausführen",
    readers: [
      {
        who: "Nora · Revenue Operations",
        sees: "Alle Regionen · Personenbezogenes maskiert",
      },
      { who: "Caleb · Account Executive", sees: "Nur West · im Klartext" },
    ],
    head: ["Firma", "E-Mail", "Telefon", "Region"],
    log: "Protokolliert · Nora und Caleb haben contact und account gelesen · SQL",
  },
} as const;

const TYPE_AT = 300;
const CPS = 60;
const ROW_EVERY = 260;

export function CrmDemo({
  locale,
  caption,
}: {
  locale: Locale;
  caption?: string;
}) {
  const l = L[locale];
  let at = TYPE_AT;
  const lines = SQL.map((line) => {
    const start = at;
    at = typedEnd(line, start, CPS) + 100;
    return { line, start };
  });
  const runAt = at + 350;
  const results = [MASKED, CLEAR].map((rows, i) => ({
    rows,
    at: runAt + 900 + i * 1700,
  }));
  const logAt = results[1]!.at + 1500;
  const timeline = useTimeline(logAt + 1400);
  const { t } = timeline;

  return (
    <DemoFrame
      timeline={timeline}
      title={l.title}
      caption={caption}
      locale={locale}
    >
      <pre className="min-h-[124px] whitespace-pre-wrap rounded-md border border-[#0a0a0a]/20 bg-[#f6f6f6] p-3 font-mono text-[12px] leading-5 text-[#0a0a0a]">
        {lines.map(({ line, start }) => (
          <div key={line}>
            {typed(line, t, start, CPS)
              .split(KEYWORDS)
              .map((part, i) => (
                <span
                  key={i}
                  className={i % 2 === 1 ? "font-semibold" : undefined}
                >
                  {part}
                </span>
              ))}
            <Caret on={t >= start && t < typedEnd(line, start, CPS) + 100} />
          </div>
        ))}
      </pre>
      <div className="mt-3">
        <PressButton t={t} at={runAt} label={`▶ ${l.run}`} />
      </div>

      {results.map((result, reader) => {
        const info = l.readers[reader]!;
        return (
          <div
            key={info.who}
            className="mt-4"
            style={{ opacity: step(t, result.at - 300, 300) }}
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="font-mono text-[11px] font-bold uppercase tracking-[0.1em]">
                {info.who}
              </p>
              <span
                className={cn(
                  "border border-[#0a0a0a] px-1.5 py-0.5 font-mono text-[10.5px] leading-4",
                  reader === 0 ? "bg-white" : "bg-accent text-black",
                )}
              >
                {info.sees}
              </span>
            </div>
            {/* A phone has no room for four columns, and the region and the
                phone number are where the two answers differ. */}
            <ul className="mt-1.5 border-t-2 border-[#0a0a0a] font-mono text-[11px] leading-5 sm:hidden">
              {result.rows.map(([company, email, phone, region], i) => (
                <li
                  key={company}
                  className="border-b border-[#0a0a0a]/10 py-1.5"
                  style={{ opacity: step(t, result.at + i * ROW_EVERY, 260) }}
                >
                  <span className="flex justify-between gap-3 font-semibold">
                    {company} <span>{region}</span>
                  </span>
                  <span
                    className={cn(
                      "block break-all",
                      reader === 0 && "bg-[#0a0a0a]/5",
                    )}
                  >
                    {email}
                  </span>
                  <span
                    className={cn("block", reader === 0 && "bg-[#0a0a0a]/5")}
                  >
                    {phone}
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-1.5 hidden sm:block">
              <table className="w-full border-collapse text-left font-mono text-[11px] leading-5 text-[#0a0a0a]">
                <thead>
                  <tr className="border-b-2 border-[#0a0a0a] bg-transparent">
                    {l.head.map((label) => (
                      <th
                        key={label}
                        scope="col"
                        className="bg-transparent py-1 pr-3 font-bold text-[#0a0a0a]"
                      >
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((row, i) => (
                    <tr
                      key={row[0]}
                      className="border-b border-[#0a0a0a]/10"
                      style={{
                        opacity: step(t, result.at + i * ROW_EVERY, 260),
                      }}
                    >
                      {row.map((value, column) => (
                        <td
                          key={l.head[column]}
                          className={cn(
                            "whitespace-nowrap py-1 pr-3",
                            reader === 0 &&
                              (column === 1 || column === 2) &&
                              "bg-[#0a0a0a]/5",
                          )}
                        >
                          {value}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}

      <p
        className="mt-4 border-l-4 border-accent pl-3 font-mono text-[11px] leading-5"
        style={{ opacity: step(t, logAt, 400) }}
      >
        {l.log}
      </p>
    </DemoFrame>
  );
}
