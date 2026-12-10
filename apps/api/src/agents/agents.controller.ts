import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBody,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AgentReviewStatus, AgentStatus } from '@prisma/client';
import { Requires, SignedInOnly } from '../identity/access.decorators';
import {
  AgentDetailDto,
  AgentDto,
  AgentReviewItemDto,
  AgentTemplatesResponseDto,
  AgentUsageResponseDto,
  CreateAgentDto,
  TestAgentDto,
  TestAgentResultDto,
  UpdateAgentDto,
  UpdateAgentScopeDto,
} from './agent.dto';
import { AgentsService } from './agents.service';

@ApiTags('Agents')
@Controller('agents')
export class AgentsController {
  constructor(private readonly agents: AgentsService) {}

  @Get()
  @Requires('agent.view')
  @ApiOperation({
    summary: 'List automated agents in this workspace',
    description:
      'Visible to everyone in the workspace so teams can see which agents already exist and avoid duplicates. Optional sourceId/assetId filters return agents covering that resource.',
  })
  @ApiQuery({ name: 'mine', required: false, type: Boolean })
  @ApiQuery({ name: 'sourceId', required: false, type: String })
  @ApiQuery({ name: 'assetId', required: false, type: String })
  @ApiOkResponse({ type: [AgentDto] })
  list(
    @Query('mine') mine?: string,
    @Query('sourceId') sourceId?: string,
    @Query('assetId') assetId?: string,
  ): Promise<AgentDto[]> {
    return this.agents.list({
      mine: mine === 'true' || mine === '1',
      sourceId: sourceId?.trim() || undefined,
      assetId: assetId?.trim() || undefined,
    });
  }

  @Get('templates')
  @Requires('agent.view')
  @ApiOperation({
    summary: 'List starter templates, action areas, and subscribable events',
  })
  @ApiOkResponse({ type: AgentTemplatesResponseDto })
  templates(): Promise<AgentTemplatesResponseDto> {
    return this.agents.templates();
  }

  @Get('usage')
  @Requires('agent.view')
  @ApiOperation({
    summary: 'Aggregated automated agent token usage and estimated cost',
  })
  @ApiQuery({ name: 'days', required: false, type: Number })
  @ApiOkResponse({ type: AgentUsageResponseDto })
  usage(@Query('days') days?: string): Promise<AgentUsageResponseDto> {
    return this.agents.usage(days ? Number(days) : 30);
  }

  @Get('reviews')
  @SignedInOnly()
  @Requires('workspace.view')
  @ApiOperation({
    summary: 'List human-in-the-loop review items raised by your agents',
  })
  @ApiQuery({ name: 'status', required: false, enum: AgentReviewStatus })
  @ApiOkResponse({ type: [AgentReviewItemDto] })
  listReviews(
    @Query('status') status?: string,
  ): Promise<AgentReviewItemDto[]> {
    const parsed = (Object.values(AgentReviewStatus) as string[]).includes(
      status ?? '',
    )
      ? (status as AgentReviewStatus)
      : undefined;
    return this.agents.listReviews(parsed);
  }

  @Post('reviews/:id/handle')
  @SignedInOnly()
  @Requires('workspace.view')
  @HttpCode(200)
  @ApiOperation({ summary: 'Mark an agent review item as handled' })
  @ApiOkResponse({ type: AgentReviewItemDto })
  handleReview(@Param('id') id: string): Promise<AgentReviewItemDto> {
    return this.agents.settleReview(id, 'HANDLED');
  }

  @Post('reviews/:id/dismiss')
  @SignedInOnly()
  @Requires('workspace.view')
  @HttpCode(200)
  @ApiOperation({ summary: 'Dismiss an agent review item' })
  @ApiOkResponse({ type: AgentReviewItemDto })
  dismissReview(@Param('id') id: string): Promise<AgentReviewItemDto> {
    return this.agents.settleReview(id, 'DISMISSED');
  }

  @Get(':id')
  @Requires('agent.view')
  @ApiOperation({ summary: 'Get one automated agent with recent runs' })
  @ApiOkResponse({ type: AgentDetailDto })
  get(@Param('id') id: string): Promise<AgentDetailDto> {
    return this.agents.get(id);
  }

  @Post()
  @SignedInOnly()
  @Requires('agent.automate')
  @ApiOperation({
    summary: 'Create an automated agent that acts on your behalf',
  })
  @ApiBody({ type: CreateAgentDto })
  @ApiResponse({ status: 201, type: AgentDto })
  create(@Body() dto: CreateAgentDto): Promise<AgentDto> {
    return this.agents.create(dto);
  }

  @Patch(':id')
  @SignedInOnly()
  @Requires('agent.automate')
  @ApiOperation({ summary: 'Update your own automated agent' })
  @ApiBody({ type: UpdateAgentDto })
  @ApiOkResponse({ type: AgentDto })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateAgentDto,
  ): Promise<AgentDto> {
    return this.agents.update(id, dto);
  }

  @Patch(':id/scope')
  @SignedInOnly()
  @Requires('agent.automate')
  @ApiOperation({
    summary: 'Attach or detach a source or asset on your own agent',
  })
  @ApiBody({ type: UpdateAgentScopeDto })
  @ApiOkResponse({ type: AgentDto })
  updateScope(
    @Param('id') id: string,
    @Body() dto: UpdateAgentScopeDto,
  ): Promise<AgentDto> {
    return this.agents.updateScope(id, dto);
  }

  @Post(':id/pause')
  @SignedInOnly()
  @Requires('workspace.view')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Pause an automated agent (owner or Workspace admin)',
  })
  @ApiOkResponse({ type: AgentDto })
  pause(@Param('id') id: string): Promise<AgentDto> {
    return this.agents.setStatus(id, AgentStatus.PAUSED);
  }

  @Post(':id/resume')
  @SignedInOnly()
  @Requires('workspace.view')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Resume a paused automated agent (owner or Workspace admin)',
  })
  @ApiOkResponse({ type: AgentDto })
  resume(@Param('id') id: string): Promise<AgentDto> {
    return this.agents.setStatus(id, AgentStatus.ACTIVE);
  }

  @Delete(':id')
  @SignedInOnly()
  @Requires('workspace.view')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Delete an automated agent (owner or Workspace admin)',
  })
  @ApiResponse({ status: 204, description: 'Deleted.' })
  remove(@Param('id') id: string): Promise<void> {
    return this.agents.remove(id);
  }

  @Post(':id/test')
  @SignedInOnly()
  @Requires('agent.automate')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Run a test execution of your own agent (dry-run by default)',
  })
  @ApiBody({ type: TestAgentDto })
  @ApiOkResponse({ type: TestAgentResultDto })
  test(
    @Param('id') id: string,
    @Body() dto: TestAgentDto,
  ): Promise<TestAgentResultDto> {
    return this.agents.test(id, dto);
  }
}
