import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

const WORKSPACE_IDS_DESCRIPTION =
  'Workspace ids the token is limited to. Omit, send null or an empty list for every workspace its person can see, including workspaces created later.';

export class CreateTenantMcpTokenDto {
  @ApiProperty({
    description: 'Human-readable label for this MCP token.',
    example: 'Claude Desktop on my laptop',
  })
  name: string;

  @ApiPropertyOptional({
    description: WORKSPACE_IDS_DESCRIPTION,
    type: [String],
    nullable: true,
  })
  workspaceIds?: string[] | null;
}

export class UpdateTenantMcpTokenDto {
  @ApiPropertyOptional({ example: 'Claude Desktop (work)' })
  name?: string;

  @ApiPropertyOptional({
    description:
      'False revokes the token: it stops authorizing MCP requests. True restores it.',
  })
  isActive?: boolean;

  @ApiPropertyOptional({
    description: WORKSPACE_IDS_DESCRIPTION,
    type: [String],
    nullable: true,
  })
  workspaceIds?: string[] | null;
}

export class TenantMcpTokenDto {
  @ApiProperty({ example: '6c0ae0a4-2740-4c37-aa29-c9c69522e053' })
  id: string;

  @ApiProperty({ example: 'Claude Desktop on my laptop' })
  name: string;

  @ApiProperty({
    description: 'Actor reference of the person the token acts for.',
    example: 'user:9a1d…',
  })
  owner: string;

  @ApiPropertyOptional({ nullable: true, example: 'Dana Example' })
  ownerName: string | null;

  @ApiProperty({
    description: 'Whether the token belongs to the caller.',
  })
  mine: boolean;

  @ApiProperty({ example: 'cfmcp_6c0ae0a4...a1b2c' })
  tokenPreview: string;

  @ApiProperty()
  isActive: boolean;

  @ApiProperty({
    type: [String],
    nullable: true,
    description:
      'Workspaces the token is limited to; null for every workspace its person can see.',
  })
  workspaceIds: string[] | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  lastUsedAt: Date | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  revokedAt: Date | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;
}

export class TenantMcpTokenCreatedDto extends TenantMcpTokenDto {
  @ApiProperty({
    description: 'The token itself. Returned only once, at creation.',
    example: 'cfmcp_6c0ae0a4-2740-4c37-aa29-c9c69522e053.<secret>',
  })
  plainTextToken: string;
}

export class TenantMcpWorkspaceDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ example: 'finance' })
  slug: string;

  @ApiProperty({ example: 'Finance' })
  name: string;

  @ApiProperty({
    description:
      'Whether the workspace allows MCP (its admins switch it in workspace settings).',
  })
  mcpEnabled: boolean;

  @ApiProperty()
  paused: boolean;
}

export class McpConnectionRoleDto {
  @ApiProperty({ example: 'viewer' })
  key: string;

  @ApiProperty({ example: 'Viewer' })
  title: string;
}

/** One person's MCP token that reaches a workspace, as that workspace sees it. */
export class WorkspaceMcpConnectionDto {
  @ApiProperty({ example: '6c0ae0a4-2740-4c37-aa29-c9c69522e053' })
  id: string;

  @ApiProperty({ example: 'Claude Desktop on my laptop' })
  name: string;

  @ApiProperty({
    description: 'Actor reference of the person the token acts for.',
    example: 'user:9a1d…',
  })
  owner: string;

  @ApiPropertyOptional({ nullable: true, example: 'Dana Example' })
  ownerName: string | null;

  @ApiProperty({ description: 'Whether the token belongs to the caller.' })
  mine: boolean;

  @ApiProperty({ description: 'False once revoked.' })
  isActive: boolean;

  @ApiProperty({
    description:
      'True when the token reaches every workspace its person can see; false when it was limited to some, this one among them.',
  })
  allWorkspaces: boolean;

  @ApiProperty({
    type: [McpConnectionRoleDto],
    description:
      'The roles the person holds in this workspace (through their groups). Grants on single sources or tables come on top.',
  })
  roles: McpConnectionRoleDto[];

  @ApiProperty({
    description: 'MCP tools the person may use here that only read.',
    example: 61,
  })
  readTools: number;

  @ApiProperty({
    description: 'MCP tools the person may use here that change something.',
    example: 0,
  })
  changeTools: number;

  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  lastUsedAt: Date | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}

export class WorkspaceMcpConnectionsDto {
  @ApiProperty({
    description: 'Whether MCP is allowed in this workspace at all.',
  })
  mcpEnabled: boolean;

  @ApiProperty({
    description:
      "Whether the caller sees other people's connections (they can see this workspace's access), or only their own.",
  })
  showsEveryone: boolean;

  @ApiProperty({ description: 'MCP tools there are in all.', example: 185 })
  totalTools: number;

  @ApiProperty({
    type: [WorkspaceMcpConnectionDto],
    description:
      "The caller's own connections first, then other people's; only of people who can still open this workspace.",
  })
  connections: WorkspaceMcpConnectionDto[];
}
