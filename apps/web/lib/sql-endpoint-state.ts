/**
 * What the app may say about SQL connections, from the endpoint the API
 * reports. Pure (a type-only import), so it is unit tested without the client.
 *
 * - `loading`: the endpoint has not arrived. Show nothing: rendering a control
 *   first and hiding it when the answer is "off" is what made the connect
 *   button flash on and off.
 * - `off`: this deployment runs no SQL gateway (Helm `sqlGateway.enabled:
 *   false`).
 * - `unconfigured`: the gateway runs, but has no public address
 *   (`sqlGateway.publicHost`, `SQL_GATEWAY_PUBLIC_HOST`), so there is nothing
 *   to tell a tool. The app warns and links the setup guide.
 * - `ready`: connection details can be shown.
 */
import type { DataConnectionEndpointDto } from "@workspace/api-client";

export type EndpointState = "loading" | "off" | "unconfigured" | "ready";

export function endpointState(
  endpoint: Pick<DataConnectionEndpointDto, "enabled" | "configured"> | null,
): EndpointState {
  if (!endpoint) return "loading";
  if (!endpoint.enabled) return "off";
  return endpoint.configured ? "ready" : "unconfigured";
}

/**
 * The setup guide, from the documentation served beside the app: every ingress
 * (LoadBalancer, NodePort, Traefik, ingress-nginx, Docker) and the public host.
 */
export const SQL_SETUP_DOCS_HREF =
  "/docs/sql-connections/#making-the-endpoint-reachable";

const NPGSQL_SSL_MODE: Record<string, string> = {
  "verify-full": "VerifyFull",
  "verify-ca": "VerifyCA",
  require: "Require",
  disable: "Disable",
};

/** Which tools can start with TLS, and how to tell them to. */
export const SQL_DIRECT_TLS_DOCS_HREF = "/docs/sql-connections/#direct-tls";

export type EndpointTlsFlags = {
  tlsEnabled: boolean;
  hasCa: boolean;
  directTls: boolean;
};

/** Effective TLS flags derived once from an endpoint DTO. */
export function endpointTlsFlags(
  endpoint: Pick<
    DataConnectionEndpointDto,
    "sslMode" | "caCertificate" | "directTls"
  >,
): EndpointTlsFlags {
  const tlsEnabled = endpoint.sslMode !== "disable";
  return {
    tlsEnabled,
    hasCa: tlsEnabled && Boolean(endpoint.caCertificate),
    directTls: tlsEnabled && endpoint.directTls,
  };
}

export type PowerBiHintKey =
  | "sqlConnections.powerBiHintNoTls"
  | "sqlConnections.powerBiHintDirectTls"
  | "sqlConnections.powerBiHintDirectTlsPublicCa"
  | "sqlConnections.powerBiHint"
  | "sqlConnections.powerBiHintPublicCa";

/** Translation key for the Power BI connection hint matching the endpoint's TLS mode. */
export function powerBiHintKey(
  endpoint: Pick<
    DataConnectionEndpointDto,
    "sslMode" | "caCertificate" | "directTls"
  >,
): PowerBiHintKey {
  const { tlsEnabled, hasCa, directTls } = endpointTlsFlags(endpoint);
  if (!tlsEnabled) return "sqlConnections.powerBiHintNoTls";
  if (directTls) {
    return hasCa
      ? "sqlConnections.powerBiHintDirectTls"
      : "sqlConnections.powerBiHintDirectTlsPublicCa";
  }
  return hasCa
    ? "sqlConnections.powerBiHint"
    : "sqlConnections.powerBiHintPublicCa";
}

/**
 * How common tools connect, from the endpoint and a connection's user name.
 *
 * With `directTls` the address only answers clients that start with TLS, so
 * every string carries the option, each in its driver's own spelling (libpq
 * `sslnegotiation`, pgJDBC `sslNegotiation`, ODBC through `Pqopt`). Power BI's
 * own PostgreSQL connector cannot do it and goes through ODBC there: `powerBi`
 * has no user or password, which Power BI asks for separately.
 */
export function connectionStrings(
  endpoint: Pick<
    DataConnectionEndpointDto,
    "host" | "port" | "database" | "sslMode" | "caCertificate" | "directTls"
  >,
  username: string,
  password = "<password>",
) {
  const host = endpoint.host ?? "<host>";
  const { port, database, sslMode } = endpoint;
  const caPath = "classifyre-sql-ca.crt";
  const { tlsEnabled, hasCa: withCa, directTls: direct } = endpointTlsFlags(endpoint);
  const npgsqlMode = NPGSQL_SSL_MODE[sslMode] ?? "VerifyFull";
  // With `verify-full`, libpq and pgJDBC look for a file of their own and fail
  // without it, also for a publicly trusted certificate: those have to be told
  // to trust what the machine trusts (libpq 16 or later).
  const rootCert = !tlsEnabled ? [] : [`sslrootcert=${withCa ? caPath : "system"}`];
  const jdbcTrust = !tlsEnabled
    ? []
    : withCa
      ? rootCert
      : ["sslfactory=org.postgresql.ssl.DefaultJavaSSLFactory"];
  const libpq = [...rootCert, ...(direct ? ["sslnegotiation=direct"] : [])];
  const odbcTail = `SSLMode=${sslMode};${libpq.length ? `Pqopt={${libpq.join(" ")}};` : ""}`;
  const odbcServer = `Server=${host};Port=${port};Database=${database}`;
  return {
    psql: `psql "${[`host=${host} port=${port} dbname=${database} user=${username} sslmode=${sslMode}`, ...libpq].join(" ")}"`,
    uri: `postgresql://${encodeURIComponent(username)}@${host}:${port}/${encodeURIComponent(database)}?${[`sslmode=${sslMode}`, ...libpq].join("&")}`,
    jdbc: `jdbc:postgresql://${host}:${port}/${database}?${[
      `user=${username}`,
      `ssl=${tlsEnabled}`,
      `sslmode=${sslMode}`,
      ...jdbcTrust,
      ...(direct ? ["sslNegotiation=direct"] : []),
    ].join("&")}`,
    odbc: `Driver={PostgreSQL Unicode};${odbcServer};Uid=${username};Pwd=${password};${odbcTail}`,
    powerBi: direct
      ? `Driver={PostgreSQL Unicode(x64)};${odbcServer};${odbcTail}`
      : `Host=${host};Port=${port};Database=${database};Username=${username};Password=${password};SSL Mode=${npgsqlMode}${withCa ? `;Root Certificate=${caPath}` : ""}`,
  };
}
