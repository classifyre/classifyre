import { shutdownTracing } from './tracing';
import 'dotenv/config';
import { NestFactory, Reflector } from '@nestjs/core';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { AppModule } from './app.module';
import { ROWS_MEDIA_TYPE } from './workflows/workflow-result.store';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { dropShadowedQueryParams } from './openapi-document';
import { Logger } from '@nestjs/common';
import multipart from '@fastify/multipart';
import underPressure from '@fastify/under-pressure';
import { TenantMcpGatewayService } from './tenant-integrations/mcp/tenant-mcp-gateway.service';
import { assertIamAllowed } from './identity/iam-config';
import type { IdentityService } from './identity/identity.service';
import { IDENTITY } from './identity/identity.tokens';
import { PrismaExceptionFilter } from './filters/prisma-exception.filter';
import { DbRetryInterceptor } from './interceptors/db-retry.interceptor';
import { withDbRetry } from './db/db-retry';
import { applyAllPendingMigrations } from './database-migrations';
import { selectDatabaseForMode } from './database-mode';
import { ClsService } from 'nestjs-cls';
import { NamespaceRegistryService } from './registry/namespace-registry.service';
import {
  namespaceRewriteUrl,
  registerNamespaceHook,
} from './namespace/namespace-request.hook';
import { PrismaClientManager } from './prisma/prisma-client-manager';
import { InternalApiKeyService } from './internal-api-key.service';
import compress from '@fastify/compress';
import { constants as zlibConstants } from 'node:zlib';
import { OSSIE_MEDIA_TYPE } from './standards/ossie';
import { resolveHeapGuard, rssGuardBytes } from './utils/heap-guard';
import { serviceRole } from './service-role';

// No API-side ceiling on request bodies. The CLI posts whole assets in a single
// bulk request and a single asset (large parquet/archive payloads, extracted
// text, findings) can exceed any fixed cap we would pick, so a 413 is always an
// ingestion bug rather than a useful guard. Set API_BODY_LIMIT_BYTES to a
// positive integer only if a deployment deliberately wants a ceiling back.
const BODY_LIMIT_BYTES = (() => {
  const configured = Number.parseInt(
    process.env.API_BODY_LIMIT_BYTES ?? '',
    10,
  );
  return Number.isFinite(configured) && configured > 0
    ? configured
    : Number.MAX_SAFE_INTEGER;
})();

async function bootstrap() {
  // Sign-in is always on: refuse a setup that misses its keys.
  assertIamAllowed();
  // The control database, never the open one of older installs.
  selectDatabaseForMode();
  const logger = new Logger('Bootstrap');
  const port = process.env.PORT ?? 8000;

  // Postgres may be restarting in the same rollout: wait about a minute for it
  // instead of failing the boot. Migrations already applied are skipped.
  await withDbRetry(applyAllPendingMigrations, {
    attempts: 35,
    baseDelayMs: 250,
    maxDelayMs: 2500,
    label: 'startup migrations',
  });

  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    // `rewriteUrl` runs pre-routing and strips a leading `/<namespace-slug>` so
    // the existing (namespace-blind) routes keep matching; the slug is resolved
    // to a tenant schema by the onRequest hook registered below.
    new FastifyAdapter({
      bodyLimit: BODY_LIMIT_BYTES,
      rewriteUrl: namespaceRewriteUrl,
      // Bound request header+body receive time (slowloris guard) without setting
      // connectionTimeout, which would drop sockets mid-flight during legitimate
      // long-running operations like new-workspace Prisma migrations or queries.
      requestTimeout: 300_000,
      keepAliveTimeout: 65_000,
    }),
  );

  // Enable NestJS lifecycle shutdown hooks (SIGTERM/SIGINT) so database pools,
  // pg-boss queues, embedding workers, and the SQL gateway drain cleanly.
  app.enableShutdownHooks();

  // Baseline security headers on every API response.
  app
    .getHttpAdapter()
    .getInstance()
    .addHook('onSend', async (request, reply, payload) => {
      if (!reply.hasHeader('x-content-type-options')) {
        reply.header('X-Content-Type-Options', 'nosniff');
      }
      if (!reply.hasHeader('referrer-policy')) {
        reply.header('Referrer-Policy', 'no-referrer');
      }
      if (!reply.hasHeader('x-frame-options')) {
        const isDocs =
          request.url.startsWith('/docs') ||
          request.url.startsWith('/api/docs');
        reply.header('X-Frame-Options', isDocs ? 'SAMEORIGIN' : 'DENY');
      }
      return payload;
    });

  app.enableCors({
    origin: process.env.CORS_ORIGIN ?? 'http://localhost:3000',
    // @fastify/cors (used by the Fastify adapter) defaults Access-Control-Allow-
    // Methods to only 'GET,HEAD,POST' — unlike the Express cors package. The
    // a UI served from another origin talks to the API cross-origin,
    // so without listing PUT/PATCH/DELETE every mutating request fails preflight.
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  // A query job posts its result as an Arrow IPC stream (docs/prd/DQ §5);
  // the route stores the bytes as they came.
  app
    .getHttpAdapter()
    .getInstance()
    .addContentTypeParser(
      ['application/vnd.apache.arrow.stream', 'application/octet-stream'],
      { parseAs: 'buffer' },
      (_request, body, done) => done(null, body),
    );

  // The media type of the Ossie REST API; its controller answers for a body
  // that is no JSON, in the form that API asks for.
  app
    .getHttpAdapter()
    .getInstance()
    .addContentTypeParser(
      OSSIE_MEDIA_TYPE,
      { parseAs: 'string' },
      (_request, body, done) => done(null, body),
    );

  // Rows of a workflow on their way into a database: a table may be larger
  // than this process, so the route reads the body itself.
  app
    .getHttpAdapter()
    .getInstance()
    .addContentTypeParser(ROWS_MEDIA_TYPE, (_request, body, done) =>
      done(null, body),
    );

  // Uploads follow the same rule as JSON bodies: no size ceiling. `files: 1`
  // stays because these routes accept exactly one file per request.
  await app.register(multipart, {
    limits: {
      fileSize: BODY_LIMIT_BYTES,
      fieldSize: BODY_LIMIT_BYTES,
      files: 1,
    },
  });

  // Compress responses. The correlation graph is the reason: on a real corpus
  // it is 36,378 nodes and 135,539 edges serialised to 57 MB of JSON, which
  // the browser then has to receive and parse before drawing anything.
  // Measured on that exact payload: 57.3 MB raw -> 5.9 MB gzip -> 3.7 MB
  // brotli, so this is a 10-15x reduction on the heaviest thing the API
  // serves, for one plugin registration.
  //
  // `threshold` keeps small responses uncompressed, where the CPU cost would
  // outweigh the transfer saving. Brotli is preferred when the client offers
  // it; quality is capped well below the default 11 because the top levels
  // cost far more CPU than they save bytes on JSON this repetitive.
  await app.register(compress, {
    global: true,
    threshold: 1024,
    encodings: ['br', 'gzip', 'deflate'],
    brotliOptions: {
      params: {
        [zlibConstants.BROTLI_PARAM_QUALITY]: 4,
      },
    },
  });

  // Backpressure guard — returns 503 when the process is genuinely overloaded.
  // All thresholds are opt-in via env vars. Heap/RSS checks default to 0
  // (disabled) because NestJS+Prisma steady-state memory is deployment-specific
  // and almost always close to limits on constrained hosts; enabling them without
  // measurement causes constant false-positive 503s. Enable only after profiling.
  //
  // UNDER_PRESSURE_MAX_EVENT_LOOP_DELAY  (default: 1000 ms)
  //   Primary signal: event loop blocked above this threshold means Node is
  //   CPU-starved and genuinely cannot schedule new work.
  // UNDER_PRESSURE_MAX_HEAP_USED_BYTES   (default: 80% of the real V8 ceiling)
  //   Derived from v8.getHeapStatistics() rather than from whatever heap size
  //   the launcher requested — see utils/heap-guard.ts. An override at or above
  //   the ceiling is clamped, because such a value can never fire.
  // UNDER_PRESSURE_MAX_RSS_BYTES         (default: 1 GB)
  //   Total process memory guard. Override lower only after measuring RSS.
  // Register under-pressure for metrics sampling and the /api/health/pressure
  // status endpoint. Auto-rejection is disabled (pressureHandler is a no-op)
  // so that normal UI/API traffic is never blocked. CliBackpressureGuard reads
  // fastify.isUnderPressure() and applies the 503 selectively on the 6 CLI
  // ingestion endpoints only.
  const heapGuard = resolveHeapGuard();
  const asMb = (bytes: number) => Math.round(bytes / 1024 / 1024);
  // Logged at every boot: the requested-versus-enforced heap gap is invisible
  // otherwise, and it is what let a real install run for months with a guard
  // that could not fire.
  logger.log(
    `Heap guard: shedding CLI ingestion above ${asMb(
      heapGuard.thresholdBytes,
    )} MB of a ${asMb(heapGuard.limitBytes)} MB V8 ceiling (${heapGuard.source})`,
  );
  if (heapGuard.source === 'env-clamped') {
    logger.warn(
      `UNDER_PRESSURE_MAX_HEAP_USED_BYTES (${asMb(
        Number.parseInt(process.env.UNDER_PRESSURE_MAX_HEAP_USED_BYTES!, 10),
      )} MB) is at or above the ${asMb(
        heapGuard.limitBytes,
      )} MB ceiling V8 actually enforces and could never fire — using ${asMb(
        heapGuard.thresholdBytes,
      )} MB instead.`,
    );
  }
  await app.register(underPressure, {
    maxEventLoopDelay: parseInt(
      process.env.UNDER_PRESSURE_MAX_EVENT_LOOP_DELAY ?? '1000',
      10,
    ),
    maxHeapUsedBytes: heapGuard.thresholdBytes,
    maxRssBytes: rssGuardBytes() ?? 1024 * 1024 * 1024,
    // No-op: guard handles per-route rejection, not this global hook.
    pressureHandler: () => undefined,
    exposeStatusRoute: '/api/health/pressure',
  });

  // Retry read-only handlers that hit a transient database error (pool
  // starvation, transaction start timeout, dropped connection) before the
  // client ever sees a failure. Mutations are left alone — see the interceptor.
  app.useGlobalInterceptors(new DbRetryInterceptor(app.get(Reflector)));

  // Map transient Prisma overload errors (P2028, P2034, P2024) to 503 so the
  // CLI retry policy handles them the same way as under-pressure rejections.
  app.useGlobalFilters(new PrismaExceptionFilter());

  const role = serviceRole();
  const servesPublicApi = role === 'api' || role === 'all';
  if (servesPublicApi) {
    const config = new DocumentBuilder()
      .setTitle('Classifyre API')
      .setDescription(
        'Open-source data governance API: scans data sources for personal data and secrets, masks classified columns, and serves governed reads. ' +
          'Supports S3-Compatible Storage, Azure Blob Storage, Google Cloud Storage, PostgreSQL, MySQL, MSSQL, Oracle, Hive, Databricks, Snowflake, Dremio, Trino/Starburst, ODBC, Amazon Athena, Google BigQuery, Amazon Redshift, Iceberg REST catalogs, DuckLake, Delta Sharing, MongoDB, PowerBI, Tableau, Confluence, Jira, Service Desk, Salesforce, HubSpot, Microsoft Dynamics 365, and Attio sources. ' +
          'Built-in detectors for secrets, PII, toxic content, image classification, broken links, and security threats.\n\n' +
          '**Every path below is namespace-scoped**: the real URL is ' +
          '`/{namespace}/<path>`, where `{namespace}` is a workspace slug or its ' +
          'immutable UUID (see `GET /namespaces`). Set it in the server selector ' +
          'above so "Try it out" targets a real workspace. The only unscoped ' +
          'routes are `/namespaces`, `/ping` and `/api/health/pressure`.',
      )
      // Two servers, because the API is reachable at two different roots and a
      // relative server URL is resolved against whatever origin is serving this
      // page:
      //
      //  * Behind an ingress or the all-in-one image's proxy the API only exists under
      //    `/api` (nginx routes `/api/(.*)` to the API service and strips the
      //    prefix; the web app proxies the same path). This page itself is
      //    served as `<host>/api/docs`, so `/api/{namespace}` is the default.
      //  * Talking to the API process directly (`localhost:8000/docs`, in-cluster
      //    service DNS) there is no `/api` prefix — pick the second entry.
      //
      // The `{namespace}` variable exists because `namespaceRewriteUrl` strips
      // the leading path segment as a tenant; without it every "Try it out" call
      // 404s with `Unknown namespace '<first path segment>'`.
      .addServer(
        '/api/{namespace}',
        'Through the web gateway (ingress or the all-in-one proxy)',
        {
          namespace: {
            default: 'your-workspace-slug',
            description: 'Workspace slug or namespace UUID',
          },
        },
      )
      .addServer('/{namespace}', 'Directly against the API service', {
        namespace: {
          default: 'your-workspace-slug',
          description: 'Workspace slug or namespace UUID',
        },
      })
      .setVersion('1.0.0')
      .addTag('Health', 'Health check and API status endpoints')
      .addTag('Sources', 'Data source management and configuration')
      .addTag('Assets', 'Ingested asset retrieval and management')
      .addTag('Detectors', 'Content detection and analysis')
      .addTag(
        'Instance Settings',
        'Global instance-wide behavior and localization settings',
      )
      .setContact(
        'Classifyre Team',
        'https://github.com/classifyre/classifyre',
        'support@example.com',
      )
      .setLicense('Apache-2.0', 'https://www.apache.org/licenses/LICENSE-2.0')
      .build();

    const documentFactory = () =>
      dropShadowedQueryParams(SwaggerModule.createDocument(app, config));
    // Mounted at `/docs`, NOT `/api`. The ingress routes `/api/(.*)` to this
    // service with the `/api` prefix stripped (and the web app's `/api/[...path]`
    // proxy does the same), so anything served at `/api` on the API process is
    // unreachable from a browser — the request arrives here as `/`. `/docs`
    // survives that strip, which makes the one URL `<host>/api/docs` work through
    // the ingress, through the all-in-one/dev proxy, and `<api>/docs` work when
    // talking to the process directly.
    //
    // `docs`, `docs-json` and `docs-yaml` are all in RESERVED_PREFIXES so
    // `namespaceRewriteUrl` does not mistake them for a tenant slug. Swagger UI's
    // own assets are requested relative to the page, so they inherit whatever
    // prefix the caller used and need no further routing.
    SwaggerModule.setup('docs', app, documentFactory);
  }

  const fastify = app.getHttpAdapter().getInstance();
  const cls = app.get(ClsService);
  const namespaceRegistry = app.get(NamespaceRegistryService);
  const prismaClientManager = app.get(PrismaClientManager);
  const internalApiKey = app.get(InternalApiKeyService);

  // Resolve the leading `/<slug>` into a tenant context (404 on unknown slug)
  // before any route runs.
  const identity = app.get<IdentityService>(IDENTITY);
  registerNamespaceHook(
    fastify,
    namespaceRegistry,
    cls,
    prismaClientManager,
    internalApiKey,
    identity,
  );

  // The tenant MCP endpoint (tenant-integrations/mcp): one for every
  // workspace of a tenant, chosen per tool call. `mcp` is a reserved first
  // segment, so `/mcp` never resolves as a workspace; `/<ws>/mcp` does, and
  // the gateway answers it with a pointer to `/mcp`.
  const mcpGateway = app.get(TenantMcpGatewayService);
  const mcpHandler = async (request: any, reply: any) => {
    reply.hijack();
    try {
      await mcpGateway.handle(request.raw, reply.raw, request.body);
    } catch (error) {
      logger.error(`MCP request failed: ${String(error)}`);
      if (!reply.raw.headersSent) {
        reply.raw.statusCode = 500;
        reply.raw.setHeader('content-type', 'application/json');
      }
      if (!reply.raw.writableEnded) {
        reply.raw.end(
          JSON.stringify({
            error: 'Internal Server Error',
            message: 'Failed to process MCP request.',
          }),
        );
      }
    }
  };

  // With and without the trailing slash: clients going through the web app
  // must use `/mcp/` (its trailingSlash redirect), the ingress passes either.
  // Stateless, JSON responses only: no SSE stream to open (GET) and no
  // session to end (DELETE). The transport spec asks for 405 then, which
  // also tells clients probing for the legacy SSE transport to stop.
  const mcpMethodNotAllowed = (_request: unknown, reply: any) =>
    reply
      .code(405)
      .header('Allow', 'POST')
      .send({
        jsonrpc: '2.0',
        error: {
          code: -32000,
          message: 'Method not allowed: send MCP requests with POST.',
        },
        id: null,
      });
  for (const path of ['/mcp', '/mcp/', '/api/mcp', '/api/mcp/']) {
    fastify.post(path, mcpHandler);
    fastify.get(path, mcpMethodNotAllowed);
    fastify.delete(path, mcpMethodNotAllowed);
  }

  await app.listen(port, '0.0.0.0');
  logger.log(`Application is running on: http://localhost:${port}`);
  logger.log(
    `Swagger documentation available at: http://localhost:${port}/docs`,
  );
  logger.log(
    `MCP endpoint available at: http://localhost:${port}/mcp (also /api/mcp)`,
  );

  // Flush OpenTelemetry spans/metrics after NestJS has closed HTTP and pools.
  process.once('beforeExit', () => {
    void shutdownTracing();
  });
}
// A process with an error nobody handled is not to be trusted with anybody's
// jobs: say what it was and let the supervisor start a new one. Without this,
// `bun --watch` in development keeps the dead process and its connections.
for (const event of ['unhandledRejection', 'uncaughtException'] as const) {
  process.on(event, (error: unknown) => {
    new Logger('Process').error(
      `Stopping after an error nobody handled (${event}): ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`,
    );
    process.exit(1);
  });
}

void bootstrap().catch((error: unknown) => {
  const logger = new Logger('Bootstrap');
  const message = error instanceof Error ? error.message : String(error);
  logger.error(message);
  process.exitCode = 1;
});
