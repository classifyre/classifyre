import {
  connectionStrings,
  endpointState,
  powerBiHintKey,
  SQL_DIRECT_TLS_DOCS_HREF,
  SQL_SETUP_DOCS_HREF,
} from "./sql-endpoint-state";

const endpoint = (over: { enabled: boolean; configured: boolean }) => ({
  ...over,
  host: over.configured ? "sql.example.com" : null,
  port: 5432,
  database: "ws",
  sslMode: "verify-full" as const,
  caCertificate: null,
  directTls: false,
});

describe("endpointState", () => {
  it("is loading until the endpoint arrives (so nothing flashes)", () => {
    expect(endpointState(null)).toBe("loading");
  });

  it("is off when the deployment runs no gateway, whatever else is set", () => {
    expect(endpointState(endpoint({ enabled: false, configured: false }))).toBe(
      "off",
    );
    expect(endpointState(endpoint({ enabled: false, configured: true }))).toBe(
      "off",
    );
  });

  it("is unconfigured when the gateway runs without a public address", () => {
    expect(endpointState(endpoint({ enabled: true, configured: false }))).toBe(
      "unconfigured",
    );
  });

  it("is ready with the gateway on and a public address", () => {
    expect(endpointState(endpoint({ enabled: true, configured: true }))).toBe(
      "ready",
    );
  });
});

describe("SQL_SETUP_DOCS_HREF", () => {
  it("points at the reachability section of the bundled SQL connections docs", () => {
    expect(SQL_SETUP_DOCS_HREF).toBe(
      "/docs/sql-connections/#making-the-endpoint-reachable",
    );
  });
});

describe("connectionStrings behind a router that needs direct TLS", () => {
  const route = {
    host: "classifyre-sql.apps.example.com",
    port: 443,
    database: "finance",
    sslMode: "verify-full" as const,
    directTls: true,
  };

  it("says so in every string, each driver's own way", () => {
    expect(
      connectionStrings({ ...route, caCertificate: "PEM" }, "ana_bi", "secret"),
    ).toEqual({
      psql: 'psql "host=classifyre-sql.apps.example.com port=443 dbname=finance user=ana_bi sslmode=verify-full sslrootcert=classifyre-sql-ca.crt sslnegotiation=direct"',
      uri: "postgresql://ana_bi@classifyre-sql.apps.example.com:443/finance?sslmode=verify-full&sslrootcert=classifyre-sql-ca.crt&sslnegotiation=direct",
      jdbc: "jdbc:postgresql://classifyre-sql.apps.example.com:443/finance?user=ana_bi&ssl=true&sslmode=verify-full&sslrootcert=classifyre-sql-ca.crt&sslNegotiation=direct",
      odbc: "Driver={PostgreSQL Unicode};Server=classifyre-sql.apps.example.com;Port=443;Database=finance;Uid=ana_bi;Pwd=secret;SSLMode=verify-full;Pqopt={sslrootcert=classifyre-sql-ca.crt sslnegotiation=direct};",
      // No user or password: Power BI refuses them in the string and asks.
      powerBi:
        "Driver={PostgreSQL Unicode(x64)};Server=classifyre-sql.apps.example.com;Port=443;Database=finance;SSLMode=verify-full;Pqopt={sslrootcert=classifyre-sql-ca.crt sslnegotiation=direct};",
    });
  });

  it("needs no certificate file with a publicly trusted certificate", () => {
    const strings = connectionStrings({ ...route, caCertificate: null }, "ana_bi");
    for (const value of Object.values(strings)) {
      expect(value).not.toContain("classifyre-sql-ca.crt");
      expect(value.toLowerCase()).toContain("sslnegotiation=direct");
    }
  });

  it("links the section of the bundled docs", () => {
    expect(SQL_DIRECT_TLS_DOCS_HREF).toBe("/docs/sql-connections/#direct-tls");
  });
});

describe("connectionStrings", () => {
  it("includes sslmode=verify-full and sslrootcert when TLS is enabled with a custom CA", () => {
    const strings = connectionStrings(
      {
        host: "sql.example.com",
        port: 5432,
        database: "finance",
        sslMode: "verify-full",
        caCertificate: "-----BEGIN CERTIFICATE-----\nTEST\n-----END CERTIFICATE-----",
        directTls: false,
      },
      "ana_bi",
      "secret",
    );
    expect(strings.psql).toContain("sslmode=verify-full sslrootcert=classifyre-sql-ca.crt");
    expect(strings.jdbc).toContain("ssl=true&sslmode=verify-full&sslrootcert=classifyre-sql-ca.crt");
    expect(strings.odbc).toContain(
      "SSLMode=verify-full;Pqopt={sslrootcert=classifyre-sql-ca.crt};",
    );
    expect(strings.powerBi).toContain("SSL Mode=VerifyFull;Root Certificate=classifyre-sql-ca.crt");
    expect(strings.uri).toContain("?sslmode=verify-full");
  });

  it("trusts what the machine trusts when the certificate is publicly trusted", () => {
    const strings = connectionStrings(
      {
        host: "sql.example.com",
        port: 5432,
        database: "finance",
        sslMode: "verify-full",
        caCertificate: null,
        directTls: false,
      },
      "ana_bi",
      "secret",
    );
    // Without these, verify-full fails for want of a root certificate file.
    expect(strings.psql).toContain("sslmode=verify-full sslrootcert=system\"");
    expect(strings.uri).toContain("sslmode=verify-full&sslrootcert=system");
    expect(strings.jdbc).toContain(
      "ssl=true&sslmode=verify-full&sslfactory=org.postgresql.ssl.DefaultJavaSSLFactory",
    );
    expect(strings.jdbc).not.toContain("sslrootcert");
    expect(strings.powerBi).toContain("SSL Mode=VerifyFull");
    expect(strings.powerBi).not.toContain("Root Certificate");
  });

  it("uses sslmode=disable and ssl=false with no CA when TLS is disabled", () => {
    const strings = connectionStrings(
      {
        host: "localhost",
        port: 5433,
        database: "default",
        sslMode: "disable",
        caCertificate: "ignored-if-present",
        directTls: false,
      },
      "ana_bi",
      "secret",
    );
    expect(strings.psql).toContain("sslmode=disable\"");
    expect(strings.psql).not.toContain("sslrootcert");
    expect(strings.uri).toContain("?sslmode=disable");
    expect(strings.jdbc).toContain("ssl=false&sslmode=disable");
    expect(strings.jdbc).not.toContain("ssl=true");
    expect(strings.jdbc).not.toContain("sslrootcert");
    expect(strings.odbc).toContain("SSLMode=disable;");
    expect(strings.powerBi).toContain("SSL Mode=Disable");
    expect(strings.powerBi).not.toContain("Root Certificate");
  });
});

describe("powerBiHintKey", () => {
  it("selects the hint matching TLS, direct TLS, and CA state", () => {
    expect(powerBiHintKey({ sslMode: "disable", caCertificate: "PEM", directTls: true })).toBe(
      "sqlConnections.powerBiHintNoTls",
    );
    expect(powerBiHintKey({ sslMode: "verify-full", caCertificate: "PEM", directTls: true })).toBe(
      "sqlConnections.powerBiHintDirectTls",
    );
    expect(powerBiHintKey({ sslMode: "verify-full", caCertificate: null, directTls: true })).toBe(
      "sqlConnections.powerBiHintDirectTlsPublicCa",
    );
    expect(powerBiHintKey({ sslMode: "verify-full", caCertificate: "PEM", directTls: false })).toBe(
      "sqlConnections.powerBiHint",
    );
    expect(powerBiHintKey({ sslMode: "verify-full", caCertificate: null, directTls: false })).toBe(
      "sqlConnections.powerBiHintPublicCa",
    );
  });
});
