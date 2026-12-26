import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiExcludeEndpoint,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';
import { Readable } from 'stream';
import {
  PublicRoute,
  Requires,
  SignedInOnly,
} from '../identity/access.decorators';
import { ROWS_MEDIA_TYPE, type UploadTarget } from './workflow-result.store';
import { BlockWhenPaused } from '../namespace/block-when-paused.decorator';
import { WorkflowRunsService } from './workflow-runs.service';
import {
  CreateWorkflowDto,
  RestoreWorkflowVersionDto,
  StartWorkflowRunDto,
  UpdateWorkflowDto,
  WorkflowAgentAccessDto,
  WorkflowDetailDto,
  WorkflowDto,
  WorkflowEngineDto,
  WorkflowRunDetailDto,
  WorkflowRunDto,
  WorkflowScanDto,
  WorkflowScanSettingsDto,
  WorkflowScanStartedDto,
  WorkflowStateDto,
  WorkflowVersionDetailDto,
  WorkflowVersionDto,
  WorkflowVersionNoteDto,
} from './workflows.dto';
import { WorkflowEnginesService } from './workflow-engines.service';
import { WorkflowScanService } from './workflow-scan.service';
import { WorkflowsService } from './workflows.service';

/** Code that reads governed tables and builds new ones (docs/prd/WF-workflows.md). */
@ApiTags('Workflows')
@SignedInOnly()
@Controller()
export class WorkflowsController {
  constructor(
    private readonly workflows: WorkflowsService,
    private readonly engines: WorkflowEnginesService,
    private readonly scans: WorkflowScanService,
  ) {}

  @Get('workflows')
  @Requires('workflow.view')
  @ApiOperation({ summary: 'Workflows of this workspace' })
  @ApiQuery({
    name: 'engineSourceId',
    required: false,
    description: 'Only those that run on this Spark source',
  })
  @ApiQuery({
    name: 'sourceId',
    required: false,
    description: 'Only the one whose results this source holds',
  })
  @ApiOkResponse({ type: [WorkflowDto] })
  list(
    @Query('engineSourceId', new ParseUUIDPipe({ optional: true }))
    engineSourceId?: string,
    @Query('sourceId', new ParseUUIDPipe({ optional: true }))
    sourceId?: string,
  ): Promise<WorkflowDto[]> {
    return this.workflows.list({ engineSourceId, sourceId });
  }

  @Get('workflow-engines')
  @Requires('workflow.manage')
  @ApiOperation({
    summary: 'Spark sources you may run workflows on',
    description: 'Those you have query access to.',
  })
  @ApiOkResponse({ type: [WorkflowEngineDto] })
  listEngines(): Promise<WorkflowEngineDto[]> {
    return this.engines.usable();
  }

  @Post('workflows')
  @Requires('workflow.manage')
  @ApiOperation({
    summary: 'Create a workflow',
    description: 'You own it: it runs with your rights, checked on every run.',
  })
  @ApiOkResponse({ type: WorkflowDetailDto })
  create(@Body() body: CreateWorkflowDto): Promise<WorkflowDetailDto> {
    return this.workflows.create(body);
  }

  @Get('workflows/:id')
  @Requires('workflow.view')
  @ApiOperation({ summary: 'One workflow with its code' })
  @ApiOkResponse({ type: WorkflowDetailDto })
  get(@Param('id', ParseUUIDPipe) id: string): Promise<WorkflowDetailDto> {
    return this.workflows.get(id);
  }

  @Patch('workflows/:id')
  @Requires('workflow.manage')
  @ApiOperation({ summary: 'Change your workflow' })
  @ApiOkResponse({ type: WorkflowDetailDto })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateWorkflowDto,
  ): Promise<WorkflowDetailDto> {
    return this.workflows.update(id, body);
  }

  @Delete('workflows/:id')
  @Requires('workflow.manage')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete your workflow and its results' })
  remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.workflows.remove(id);
  }

  @Post('workflows/:id/take-over')
  @Requires('workflow.manage')
  @ApiOperation({
    summary: 'Become the owner of a workflow',
    description:
      'It runs with your rights from then on. Its schedule is switched off, its secrets are removed and its result closes until the next run.',
  })
  @ApiOkResponse({ type: WorkflowDetailDto })
  takeOver(@Param('id', ParseUUIDPipe) id: string): Promise<WorkflowDetailDto> {
    return this.workflows.takeOver(id);
  }

  @Get('workflows/:id/state')
  @Requires('workflow.view')
  @ApiOperation({ summary: 'Its latest version and run, for an open page' })
  @ApiOkResponse({ type: WorkflowStateDto })
  state(@Param('id', ParseUUIDPipe) id: string): Promise<WorkflowStateDto> {
    return this.workflows.state(id);
  }

  @Get('workflows/:id/versions')
  @Requires('workflow.view')
  @ApiOperation({ summary: 'Every saved version, newest first' })
  @ApiOkResponse({ type: [WorkflowVersionDto] })
  versions(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<WorkflowVersionDto[]> {
    return this.workflows.listVersions(id);
  }

  @Get('workflows/:id/versions/:revision')
  @Requires('workflow.view')
  @ApiOperation({ summary: 'One version, with the one before it' })
  @ApiOkResponse({ type: WorkflowVersionDetailDto })
  version(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('revision', ParseIntPipe) revision: number,
  ): Promise<WorkflowVersionDetailDto> {
    return this.workflows.getVersion(id, revision);
  }

  @Patch('workflows/:id/versions/:revision')
  @Requires('workflow.manage')
  @ApiOperation({ summary: 'Say what a version was for' })
  @ApiOkResponse({ type: WorkflowVersionDto })
  annotate(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('revision', ParseIntPipe) revision: number,
    @Body() body: WorkflowVersionNoteDto,
  ): Promise<WorkflowVersionDto> {
    return this.workflows.annotate(id, revision, body.note);
  }

  @Post('workflows/:id/versions/:revision/restore')
  @Requires('workflow.manage')
  @ApiOperation({
    summary: 'Put back an earlier version, as a new one',
    description: 'Its schedule and secrets stay as they are now.',
  })
  @ApiOkResponse({ type: WorkflowDetailDto })
  restore(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('revision', ParseIntPipe) revision: number,
    @Body() body: RestoreWorkflowVersionDto,
  ): Promise<WorkflowDetailDto> {
    return this.workflows.restore(id, revision, body);
  }

  @Put('workflows/:id/agent-access')
  @Requires('workflow.manage')
  @ApiOperation({
    summary: 'Let agents connected over MCP change and run your workflow',
  })
  @ApiOkResponse({ type: WorkflowDetailDto })
  agentAccess(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: WorkflowAgentAccessDto,
  ): Promise<WorkflowDetailDto> {
    return this.workflows.setAgentAccess(id, body.enabled);
  }

  @Get('workflows/:id/scan')
  @Requires('workflow.view')
  @ApiOperation({ summary: 'How the results of a workflow are scanned' })
  @ApiOkResponse({ type: WorkflowScanSettingsDto })
  scanSettings(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<WorkflowScanSettingsDto> {
    return this.scans.settings(id);
  }

  @Put('workflows/:id/scan')
  @Requires('workflow.manage')
  @ApiOperation({
    summary: 'Choose the detectors that read the results of your workflow',
    description:
      'Used by the check of every run and by a scan started by hand. Personal data and secrets are always looked for.',
  })
  @ApiOkResponse({ type: WorkflowScanSettingsDto })
  saveScanSettings(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: WorkflowScanDto,
  ): Promise<WorkflowScanSettingsDto> {
    return this.scans.save(id, body);
  }

  @Post('workflows/:id/scan')
  @Requires('workflow.manage')
  @BlockWhenPaused()
  @ApiOperation({
    summary: 'Scan the published results of your workflow again',
    description: 'Without running it.',
  })
  @ApiOkResponse({ type: WorkflowScanStartedDto })
  scanResults(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<WorkflowScanStartedDto> {
    return this.scans.scan(id);
  }

  @Get('workflows/:id/runs')
  @Requires('workflow.view')
  @ApiOperation({ summary: 'Runs of a workflow, newest first' })
  @ApiOkResponse({ type: [WorkflowRunDto] })
  runs(@Param('id', ParseUUIDPipe) id: string): Promise<WorkflowRunDto[]> {
    return this.workflows.listRuns(id);
  }

  @Post('workflows/:id/runs')
  @Requires('workflow.manage')
  @ApiOperation({ summary: 'Run your workflow, test it, or run one cell' })
  @ApiOkResponse({ type: WorkflowRunDto })
  start(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: StartWorkflowRunDto,
  ): Promise<WorkflowRunDto> {
    return this.workflows.start(id, body);
  }

  @Get('workflow-runs/:runId')
  @Requires('workflow.view')
  @ApiOperation({ summary: 'One run' })
  @ApiOkResponse({ type: WorkflowRunDetailDto })
  run(
    @Param('runId', ParseUUIDPipe) runId: string,
  ): Promise<WorkflowRunDetailDto> {
    return this.workflows.getRun(runId);
  }

  @Post('workflow-runs/:runId/cancel')
  @Requires('workflow.manage')
  @ApiOperation({ summary: 'Stop a run' })
  @ApiOkResponse({ type: WorkflowRunDetailDto })
  cancel(
    @Param('runId', ParseUUIDPipe) runId: string,
  ): Promise<WorkflowRunDetailDto> {
    return this.workflows.cancel(runId);
  }
}

const TOKEN = 'x-workflow-run-token';

/**
 * What a workflow's job calls. It has no sign-in and no platform key, only
 * the token of its run: good while the run goes on, for its declared inputs
 * and outputs (namespace-request.hook.ts lets exactly these routes through).
 */
@ApiTags('Workflows')
@PublicRoute()
@Controller('workflow-runs/:runId')
export class WorkflowRunCallbackController {
  constructor(private readonly runs: WorkflowRunsService) {}

  @Post('reads')
  @ApiExcludeEndpoint()
  async read(
    @Param('runId', ParseUUIDPipe) runId: string,
    @Headers(TOKEN) token: string | undefined,
    @Body() body: { input?: unknown; sql?: unknown },
  ): Promise<{ id: string }> {
    return this.runs.read(await this.runs.authenticate(runId, token), body);
  }

  @Get('reads/:readId')
  @ApiExcludeEndpoint()
  async readState(
    @Param('runId', ParseUUIDPipe) runId: string,
    @Param('readId', ParseUUIDPipe) readId: string,
    @Headers(TOKEN) token: string | undefined,
  ): Promise<{ status: string; message?: string; file?: string }> {
    return this.runs.readState(
      await this.runs.authenticate(runId, token),
      readId,
    );
  }

  @Get('reads/:readId/result')
  @ApiExcludeEndpoint()
  async readResult(
    @Param('runId', ParseUUIDPipe) runId: string,
    @Param('readId', ParseUUIDPipe) readId: string,
    @Headers(TOKEN) token: string | undefined,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const body = await this.runs.readResult(
      await this.runs.authenticate(runId, token),
      readId,
    );
    await reply
      .header('content-type', 'application/vnd.apache.arrow.stream')
      .send(body);
  }

  @Post('outputs/:name/upload')
  @ApiExcludeEndpoint()
  async outputTarget(
    @Param('runId', ParseUUIDPipe) runId: string,
    @Param('name') name: string,
    @Headers(TOKEN) token: string | undefined,
    @Body() body: Record<string, unknown>,
  ): Promise<UploadTarget> {
    return this.runs.outputTarget(
      await this.runs.authenticate(runId, token),
      name,
      body,
    );
  }

  @Put('outputs/:name/rows')
  @HttpCode(204)
  @ApiExcludeEndpoint()
  async rows(
    @Param('runId', ParseUUIDPipe) runId: string,
    @Param('name') name: string,
    @Headers(TOKEN) token: string | undefined,
    @Body() body: unknown,
  ): Promise<void> {
    const run = await this.runs.authenticate(runId, token);
    if (!(body instanceof Readable)) {
      throw new BadRequestException(`Send the rows as ${ROWS_MEDIA_TYPE}.`);
    }
    await this.runs.receiveRows(run, name, body);
  }

  @Post('outputs/:name')
  @HttpCode(204)
  @ApiExcludeEndpoint()
  async stage(
    @Param('runId', ParseUUIDPipe) runId: string,
    @Param('name') name: string,
    @Headers(TOKEN) token: string | undefined,
    @Body() body: Record<string, unknown>,
  ): Promise<void> {
    await this.runs.stage(
      await this.runs.authenticate(runId, token),
      name,
      body,
    );
  }

  @Post('result')
  @HttpCode(204)
  @ApiExcludeEndpoint()
  async result(
    @Param('runId', ParseUUIDPipe) runId: string,
    @Headers(TOKEN) token: string | undefined,
    @Body() body: Record<string, unknown>,
  ): Promise<void> {
    await this.runs.authenticate(runId, token);
    await this.runs.finish(runId, body ?? {});
  }
}
