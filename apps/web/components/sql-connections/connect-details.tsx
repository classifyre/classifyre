"use client";

import { copyText } from "@workspace/ui/lib/copy-text";
import { useState } from "react";
import { Check, Copy, Download, PlugZap } from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";
import {
  connectionStrings,
  endpointState,
  endpointTlsFlags,
  powerBiHintKey,
  SQL_DIRECT_TLS_DOCS_HREF,
  type DataConnectionEndpointDto,
} from "@/lib/sql-connections";
import { SqlEndpointNotice } from "./endpoint-notice";

function CopyLine({
  value,
  label,
  testId,
}: {
  value: string;
  label: string;
  testId?: string;
}) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-start gap-2">
      <code
        data-testid={testId}
        className="min-w-0 flex-1 break-all rounded-[4px] border bg-muted/40 px-2 py-1.5 font-mono text-xs"
      >
        {value}
      </code>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="h-8 w-8 shrink-0"
        aria-label={t("sqlConnections.copy", { what: label })}
        onClick={() => {
          void copyText(value).then((ok) => {
            if (!ok) {
              toast.error(t("sqlConnections.copyFailed", { what: label }));
              return;
            }
            setCopied(true);
            toast.success(t("sqlConnections.copied", { what: label }));
            setTimeout(() => setCopied(false), 1500);
          });
        }}
      >
        {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
      </Button>
    </div>
  );
}

function downloadCa(pem: string) {
  const url = URL.createObjectURL(
    new Blob([pem], { type: "application/x-pem-file" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "classifyre-sql-ca.crt";
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * How a tool connects (docs/prd/DQ-data-query.md §5.7): host, port, database
 * and user, then the same as a psql line, a JDBC URL (DBeaver, Tableau,
 * Metabase), an ODBC string (Excel) and one for Power BI. When TLS is enabled,
 * the certificate is checked (`verify-full`) and the CA is offered when it is
 * not a public one; when TLS is disabled (`sslmode=disable`), tools connect
 * without a certificate. Where the address needs direct TLS (an OpenShift
 * Route), it says so first: an older tool only sees the connection close.
 */
export function ConnectDetails({
  endpoint,
  username,
  password,
  showNotice = true,
}: {
  endpoint: DataConnectionEndpointDto | null;
  username: string;
  password?: string;
  /** Say what is missing when the endpoint is off or has no public address; off where the caller already does. */
  showNotice?: boolean;
}) {
  const { t } = useTranslation();
  const state = endpointState(endpoint);
  if (!endpoint || state === "loading") return null;
  // No host to put in the strings: say what to set instead of showing `<host>`.
  if (state !== "ready") {
    return showNotice ? <SqlEndpointNotice endpoint={endpoint} /> : null;
  }
  const strings = connectionStrings(endpoint, username, password);
  const { hasCa, directTls } = endpointTlsFlags(endpoint);
  const hintKey = powerBiHintKey(endpoint);
  const facts: [string, string][] = [
    [t("sqlConnections.host"), endpoint.host ?? ""],
    [t("sqlConnections.port"), String(endpoint.port)],
    [t("sqlConnections.database"), endpoint.database],
    [t("sqlConnections.user"), username],
    [t("sqlConnections.ssl"), endpoint.sslMode],
  ];
  if (directTls) facts.push([t("sqlConnections.sslNegotiation"), "direct"]);
  return (
    <div className="space-y-3" data-testid="sql-connect-details">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        {facts.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-mono text-xs leading-5">{value}</dd>
          </div>
        ))}
      </dl>
      {directTls && (
        <p
          className="rounded-[4px] border border-amber-500/40 bg-amber-50/50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/20 dark:text-amber-300"
          data-testid="sql-direct-tls"
        >
          {t("sqlConnections.directTls")}{" "}
          <a
            href={SQL_DIRECT_TLS_DOCS_HREF}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium underline underline-offset-4"
          >
            {t("sqlConnections.directTlsGuide")}
          </a>
        </p>
      )}
      <Tabs defaultValue="psql">
        <TabsList className="flex-wrap">
          <TabsTrigger value="psql">psql</TabsTrigger>
          <TabsTrigger value="jdbc">JDBC</TabsTrigger>
          <TabsTrigger value="odbc">ODBC</TabsTrigger>
          <TabsTrigger value="powerbi">Power BI</TabsTrigger>
          <TabsTrigger value="uri">URI</TabsTrigger>
        </TabsList>
        <TabsContent value="psql" className="space-y-1">
          <CopyLine
            value={strings.psql}
            label="psql"
            testId="sql-connect-psql-command"
          />
        </TabsContent>
        <TabsContent value="jdbc" className="space-y-1">
          <CopyLine
            value={strings.jdbc}
            label="JDBC"
            testId="sql-connect-jdbc-command"
          />
          <p className="text-xs text-muted-foreground">
            {t("sqlConnections.jdbcHint")}
          </p>
        </TabsContent>
        <TabsContent value="odbc" className="space-y-1">
          <CopyLine
            value={strings.odbc}
            label="ODBC"
            testId="sql-connect-odbc-command"
          />
          <p className="text-xs text-muted-foreground">
            {t("sqlConnections.odbcHint")}
          </p>
        </TabsContent>
        <TabsContent value="powerbi" className="space-y-1">
          <CopyLine
            value={strings.powerBi}
            label="Power BI"
            testId="sql-connect-powerbi-command"
          />
          <p className="text-xs text-muted-foreground">{t(hintKey)}</p>
        </TabsContent>
        <TabsContent value="uri" className="space-y-1">
          <CopyLine
            value={strings.uri}
            label="URI"
            testId="sql-connect-uri-command"
          />
        </TabsContent>
      </Tabs>
      {hasCa && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => downloadCa(endpoint.caCertificate!)}
          >
            <Download className="mr-1.5 h-3.5 w-3.5" />
            {t("sqlConnections.downloadCa")}
          </Button>
          <span>{t("sqlConnections.caHint")}</span>
        </div>
      )}
    </div>
  );
}

export function ConnectIcon({ className }: { className?: string }) {
  return <PlugZap className={className} aria-hidden />;
}
