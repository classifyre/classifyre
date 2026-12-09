import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { McpToolsCatalogService } from '../mcp-tools-catalog.service';
import { McpToolSummaryDto } from '../dto/mcp-settings.dto';
import { AccessArea } from '../identity/access.decorators';

/**
 * The MCP tools as a workspace sees them. Tokens and the endpoint belong to
 * the tenant (tenant-integrations/mcp); a workspace keeps only its on/off
 * switch, `mcpEnabled` in instance settings.
 */
@ApiTags('Instance Settings')
@AccessArea({ view: 'settings.view', change: 'workspace.settings' })
@Controller('instance-settings/mcp')
export class McpSettingsController {
  constructor(
    private readonly mcpToolsCatalogService: McpToolsCatalogService,
  ) {}

  @Get('tools')
  @ApiOperation({
    summary: 'List MCP tools',
    description:
      'Returns every tool exposed by the MCP server — name, description, input parameters, and annotations — introspected directly from the registered tool definitions.',
  })
  @ApiResponse({
    status: 200,
    type: [McpToolSummaryDto],
  })
  getTools(): McpToolSummaryDto[] {
    return this.mcpToolsCatalogService.getTools();
  }
}
