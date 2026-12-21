import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export const CONNECTION_STATUSES = [
  'active',
  'pending',
  'expired',
  'revoked',
] as const;
export type ConnectionStatus = (typeof CONNECTION_STATUSES)[number];

export class DataConnectionScopeItemDto {
  @ApiProperty({ enum: ['source', 'asset', 'data_product'] })
  type: 'source' | 'asset' | 'data_product';

  @ApiProperty()
  id: string;

  @ApiProperty({
    description: 'The source or table name, as the app shows it.',
  })
  name: string;

  @ApiPropertyOptional({
    description: 'For a table: its SQL name (`source.schema.table`).',
  })
  sqlName?: string;
}

export class DataConnectionBlockDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ enum: ['source', 'asset'] })
  type: 'source' | 'asset';

  @ApiProperty()
  scopeId: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ type: String, nullable: true })
  blockedBy: string | null;

  @ApiProperty({ type: String, nullable: true })
  reason: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}

export class DataConnectionReadsDto {
  @ApiProperty({
    description: 'Table reads through the connection, last 90 days.',
  })
  count: number;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  lastAt: Date | null;
}

export class DataConnectionDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ description: 'The person it belongs to (`user:<sub>`).' })
  personRef: string;

  @ApiProperty({ description: 'What the tool signs in as.' })
  username: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Last characters of the password.',
  })
  secretPreview: string | null;

  @ApiProperty({ enum: CONNECTION_STATUSES })
  status: ConnectionStatus;

  @ApiProperty({
    type: [DataConnectionScopeItemDto],
    description: 'Empty: everything its person may query.',
  })
  scope: DataConnectionScopeItemDto[];

  @ApiProperty({ type: [DataConnectionBlockDto] })
  blocks: DataConnectionBlockDto[];

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Who gave it, when not its person.',
  })
  issuedBy: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  expiresAt: Date;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  lastUsedAt: Date | null;

  @ApiProperty({ type: String, nullable: true })
  lastUsedIp: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  revokedAt: Date | null;

  @ApiProperty({ type: String, nullable: true })
  revokedBy: string | null;

  @ApiProperty({ type: String, nullable: true })
  revokeReason: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({
    description: 'The caller may revoke it (its person, or a manager).',
  })
  canRevoke: boolean;

  @ApiPropertyOptional({
    type: DataConnectionReadsDto,
    description: 'On an asset or source listing: its reads there.',
  })
  reads?: DataConnectionReadsDto;
}

export class DataConnectionExposureOverrideDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ description: 'The table’s own rule: open or closed.' })
  open: boolean;
}

export class DataConnectionExposureDto {
  @ApiProperty({ description: 'Reachable through SQL connections (opt-in).' })
  open: boolean;

  @ApiProperty({ description: 'Open because its source is.' })
  inheritedFromSource: boolean;

  @ApiProperty({
    description:
      'For a table: has its own explicit open or closed rule overriding its source.',
  })
  overridden: boolean;

  @ApiProperty({
    description: 'Whether the parent source is open to SQL connections.',
  })
  sourceOpen: boolean;

  @ApiProperty({ type: String, nullable: true })
  openedBy: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  openedAt: Date | null;

  @ApiPropertyOptional({
    type: [DataConnectionExposureOverrideDto],
    description:
      'For a source: its tables whose own rule differs from the source rule.',
  })
  overrides?: DataConnectionExposureOverrideDto[];
}

export class DataConnectionExposureItemDto extends DataConnectionScopeItemDto {
  @ApiProperty({ type: String, nullable: true })
  openedBy: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  openedAt: Date;
}

export class DataConnectionReachableTableDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  sqlName: string;
}

export class DataConnectionReachableSourceDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  sqlName: string;

  @ApiProperty({
    description: 'The whole source is open (else only some tables).',
  })
  open: boolean;

  @ApiProperty({ type: [DataConnectionReachableTableDto] })
  tables: DataConnectionReachableTableDto[];
}

export class SetDataConnectionExposureDto {
  @ApiProperty()
  @IsBoolean()
  open: boolean;

  @ApiPropertyOptional({
    description:
      'For a table: clear its override so it inherits its source’s setting.',
  })
  @IsOptional()
  @IsBoolean()
  inherit?: boolean;
}

export class DataConnectionListDto {
  @ApiProperty({ type: [DataConnectionDto] })
  items: DataConnectionDto[];

  @ApiProperty({
    description: 'The caller may create connections of their own.',
  })
  canCreate: boolean;

  @ApiProperty({ description: 'The caller sees and manages everyone’s.' })
  canManage: boolean;

  @ApiPropertyOptional({
    description:
      'On an asset or source listing: the caller may issue and block here.',
  })
  canGovern?: boolean;

  @ApiProperty({
    description:
      'The caller may make or give a connection to everything (admins, owners, stewards, custodians).',
  })
  canConnectAll: boolean;

  @ApiPropertyOptional({
    type: DataConnectionExposureDto,
    description: 'On an asset or source listing: open to SQL connections?',
  })
  exposure?: DataConnectionExposureDto;
}

export class DataConnectionSecretDto {
  @ApiProperty({ type: DataConnectionDto })
  connection: DataConnectionDto;

  @ApiProperty({ description: 'Shown once; only a verifier is kept.' })
  password: string;
}

export class DataConnectionEndpointDto {
  @ApiProperty({
    description:
      'This deployment runs the SQL gateway (Helm `sqlGateway.enabled`; on in the all-in-one image).',
  })
  enabled: boolean;

  @ApiProperty({
    description:
      'The gateway has a public address (`sqlGateway.publicHost` / `SQL_GATEWAY_PUBLIC_HOST`). Without one it runs but nobody can be told where to connect.',
  })
  configured: boolean;

  @ApiProperty({ type: String, nullable: true })
  host: string | null;

  @ApiProperty()
  port: number;

  @ApiProperty({ description: 'The PostgreSQL database: this workspace.' })
  database: string;

  @ApiProperty({ enum: ['verify-full', 'verify-ca', 'require', 'disable'] })
  sslMode: 'verify-full' | 'verify-ca' | 'require' | 'disable';

  @ApiProperty({
    description:
      'The address only works for clients that start with TLS (`sslnegotiation=direct`): something in front of the gateway, such as an OpenShift Route, finds it by the host name in the TLS handshake. Helm `sqlGateway.directTls` / `SQL_GATEWAY_DIRECT_TLS`; unset: yes on port 443.',
  })
  directTls: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'PEM of the CA that signed the gateway certificate, when TLS is enabled and the certificate is not signed by a public CA.',
  })
  caCertificate: string | null;
}

const SCOPE_ITEM = /^(source|asset|data_product):[0-9a-f-]{36}$/i;

export class CreateDataConnectionDto {
  @ApiProperty({ example: 'Power BI' })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 365, default: 90 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  expiresInDays?: number;

  @ApiPropertyOptional({
    type: [String],
    description:
      '`source:<id>` / `asset:<id>` / `data_product:<id>` to narrow it to; empty = everything you may query.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @Matches(SCOPE_ITEM, { each: true })
  scope?: string[];
}

export class IssueDataConnectionDto extends CreateDataConnectionDto {
  @ApiProperty({ description: 'The person to give it to (`user:<sub>`).' })
  @IsString()
  @Matches(/^user:[A-Za-z0-9._:-]+$/)
  personRef: string;
}

export class RevokeDataConnectionDto {
  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class BlockDataConnectionDto {
  @ApiProperty({ enum: ['source', 'asset'] })
  @IsIn(['source', 'asset'])
  type: 'source' | 'asset';

  @ApiProperty()
  @IsUUID()
  id: string;

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}
