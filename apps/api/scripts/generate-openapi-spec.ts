#!/usr/bin/env bun
/**
 * Generate OpenAPI spec from NestJS application
 * Run with: bun run scripts/generate-openapi-spec.ts
 *
 * Builds the whole Nest DI graph but never opens a connection to anything: the
 * spec is derived from decorators alone. Several providers nonetheless parse
 * DATABASE_URL in a *field initialiser* (the registry pool, the correlation
 * lock, the scheduler pools), which runs while Nest is instantiating them — so
 * a checkout with no `.env` used to die here with a bare `exit 1`. See the
 * placeholder below and the error-visibility notes on `NestFactory.create`.
 */
import { NestFactory } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from '../src/app.module';
import { dropShadowedQueryParams } from '../src/openapi-document';
import { McpToolsCatalogService } from '../src/mcp-tools-catalog.service';
import { MCP_CAPABILITY_GROUPS, MCP_PROMPTS } from '../src/mcp-catalog';
import { CAPABILITIES } from '../src/identity/capabilities';
import { BUILT_IN_ROLES } from '../src/identity/roles';
import {
  webhookEventsDocument,
  DOMAIN_EVENTS,
} from '../src/events/domain-event-catalog';
import { mkdirSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';

/**
 * A syntactically valid connection URL for providers that build a pg Pool at
 * construction time. `new Pool(...)` is lazy — it connects on first query, and
 * this script never issues one — so a placeholder is enough and is strictly
 * better than requiring CI to provision a database to generate a spec.
 */
const PLACEHOLDER_DATABASE_URL =
  'postgresql://openapi:openapi@127.0.0.1:5432/openapi';

async function generateSpec() {
  console.log('🚀 Generating OpenAPI specification...\n');

  if (!process.env.DATABASE_URL) {
    process.env.DATABASE_URL = PLACEHOLDER_DATABASE_URL;
    console.log(
      'ℹ️  DATABASE_URL is unset — using an in-memory placeholder. ' +
        'No connection is opened while generating the spec.\n',
    );
  }

  // The identity server is never called while generating the spec, but the
  // app needs its settings to build: placeholders for whatever is unset.
  const PLACEHOLDER_IAM: Record<string, string> = {
    IAM_ISSUER_URL: 'http://identity.invalid/iam/realms/classifyre',
    IAM_INTERNAL_URL: 'http://identity.invalid/iam',
    IAM_REALM: 'classifyre',
    IAM_API_CLIENT_ID: 'classifyre-api',
    IAM_API_CLIENT_SECRET: 'openapi',
  };
  for (const [name, value] of Object.entries(PLACEHOLDER_IAM)) {
    process.env[name] ||= value;
  }

  // `abortOnError: false` makes Nest reject the promise instead of logging
  // through its own logger and calling process.exit(1). With `logger: false`
  // that exit printed nothing whatsoever, which is how a real initialisation
  // failure reached CI as an unexplained "exited with code 1".
  const app = await NestFactory.create(AppModule, {
    logger: false,
    abortOnError: false,
  });

  const config = new DocumentBuilder()
    .setTitle('Classifyre API')
    .setDescription(
      'Open-source data governance API: scans data sources for personal data and secrets, masks classified columns, and serves governed reads. ' +
        'Supports S3-Compatible Storage, Azure Blob Storage, Google Cloud Storage, PostgreSQL, MySQL, MSSQL, Oracle, Hive, Databricks, Snowflake, Dremio, Trino/Starburst, ODBC, Amazon Athena, Google BigQuery, Amazon Redshift, Iceberg REST catalogs, DuckLake, Delta Sharing, MongoDB, PowerBI, Tableau, Confluence, Jira, Service Desk, Salesforce, HubSpot, Microsoft Dynamics 365, and Attio sources. ' +
        'Built-in detectors for secrets, PII, toxic content, image classification, broken links, and security threats.',
    )
    .setVersion('1.0.0')
    .addTag('Health', 'Health check and API status endpoints')
    .addTag('Sources', 'Data source management and configuration')
    .addTag('Assets', 'Ingested asset retrieval and management')
    .addTag('Detectors', 'Content detection and analysis')
    .addTag('Notifications', 'Notification feed and alert management')
    .addTag(
      'Instance Settings',
      'Global instance-wide behavior and localization settings',
    )
    .setContact(
      'Classifyre Team',
      'https://github.com/classifyre/classifyre',
      'support@example.com',
    )
    .setLicense('MIT', 'https://opensource.org/licenses/MIT')
    .build();

  const document = dropShadowedQueryParams(
    SwaggerModule.createDocument(app, config),
  );

  // Write OpenAPI spec to file
  const outputPath = join(__dirname, '../openapi.json');
  const rootOutputPath = join(__dirname, '../../../openapi.json');
  const serialized = JSON.stringify(document, null, 2);
  writeFileSync(outputPath, serialized);
  writeFileSync(rootOutputPath, serialized);

  console.log('✅ OpenAPI spec generated successfully!');
  console.log(`📄 File: ${outputPath}`);
  console.log(`📄 Root mirror: ${rootOutputPath}`);
  console.log(`📊 Endpoints: ${Object.keys(document.paths).length}`);
  console.log(`🏷️  Tags: ${document.tags?.length || 0}`);

  // The MCP tool catalog for the docs site (Settings → MCP Server), read back
  // from the tools the server really registers, like the settings page does —
  // so the documented tools, scopes and parameters cannot drift from the code.
  const tools = app.get(McpToolsCatalogService).getTools();
  const catalog = {
    groups: MCP_CAPABILITY_GROUPS.map((group) => ({
      id: group.id,
      title: group.title,
      description: group.description,
      operations: group.operations,
      tools: group.toolNames.map((name) => {
        const tool = tools.find((t) => t.name === name);
        return {
          name,
          title: tool?.title ?? name,
          description: tool?.description ?? '',
          readOnly: tool?.readOnly ?? false,
          destructive: tool?.destructive ?? false,
          idempotent: tool?.idempotent ?? false,
          parameters: tool?.parameters ?? [],
        };
      }),
    })),
    prompts: MCP_PROMPTS,
  };
  const catalogPath = join(
    __dirname,
    '../../documentation/src/_generated/mcp-catalog.json',
  );
  mkdirSync(dirname(catalogPath), { recursive: true });
  writeFileSync(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`);
  console.log(
    `🧰 MCP catalog: ${tools.length} tools in ${catalog.groups.length} groups → ${catalogPath}`,
  );

  // Roles and capabilities for the docs site (Access & Sign-in), from the
  // definitions the API enforces, so the documented rights cannot drift.
  const accessPath = join(
    __dirname,
    '../../documentation/src/_generated/access-catalog.json',
  );
  const access = {
    capabilities: CAPABILITIES.map(({ id, scope, description }) => ({
      id,
      scope,
      description,
    })),
    roles: BUILT_IN_ROLES.map((role) => ({
      key: role.key,
      title: role.title,
      scope: role.scope,
      capabilities: [...role.capabilities],
    })),
  };
  writeFileSync(accessPath, `${JSON.stringify(access, null, 2)}\n`);
  console.log(
    `🔑 Access catalog: ${access.roles.length} roles, ${access.capabilities.length} capabilities → ${accessPath}`,
  );

  // The webhook event catalogue for the docs site (Webhooks → Events), from
  // the catalogue the API validates subscriptions against.
  const eventsPath = join(
    __dirname,
    '../../documentation/src/_generated/webhook-events.json',
  );
  const events = webhookEventsDocument();
  writeFileSync(eventsPath, `${JSON.stringify(events, null, 2)}\n`);
  console.log(
    `🪝 Webhook events: ${DOMAIN_EVENTS.length} in ${events.categories.length} categories → ${eventsPath}`,
  );

  await app.close();
}

generateSpec().catch((error) => {
  console.error('❌ Failed to generate OpenAPI spec:', error);
  process.exit(1);
});
