import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ActorRef } from '../identity/actor-ref.decorator';
import { CasesService } from '../cases.service';
import {
  AddEvidenceDto,
  AddFindingDto,
  AttachFindingsDto,
  AttachFindingsResponseDto,
  CaseEvidenceDto,
  CaseFindingDto,
  CaseListResponseDto,
  CaseResponseDto,
  CloseCaseDto,
  CloseCaseResponseDto,
  CreateCaseDto,
  LinkInquiriesDto,
  SetInquiryAutoPullDto,
  PullFromInquiryDto,
  PullFromInquiryResponseDto,
  QueryCasesDto,
  UpdateCaseDto,
  UpdateCaseFindingNoteDto,
  UpdateEvidenceNoteDto,
} from '../dto/case.dto';
import { AddCaseSubjectsDto, CaseDependentDto } from '../dto/case-subjects.dto';
import { GraphResponseDto } from '../dto/graph.dto';
import { AccessArea, Requires } from '../identity/access.decorators';

@ApiTags('cases')
@AccessArea({ view: 'case.view', change: 'case.edit' })
@Controller('cases')
export class CasesController {
  constructor(private readonly casesService: CasesService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create an incident (optionally linking questions)',
  })
  @ApiResponse({ status: 201, type: CaseResponseDto })
  create(
    @Body() dto: CreateCaseDto,
    @ActorRef() actor: string | undefined,
  ): Promise<CaseResponseDto> {
    return this.casesService.create({
      ...dto,
      createdBy: dto.createdBy ?? actor,
    });
  }

  @Get()
  @ApiOperation({ summary: 'List incidents' })
  @ApiResponse({ status: 200, type: CaseListResponseDto })
  list(@Query() query: QueryCasesDto): Promise<CaseListResponseDto> {
    return this.casesService.list(query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get an incident with evidence, findings and linked questions',
  })
  @ApiResponse({ status: 200, type: CaseResponseDto })
  async findOne(@Param('id') id: string): Promise<CaseResponseDto> {
    const found = await this.casesService.findOne(id);
    if (!found) throw new NotFoundException(`Case with ID ${id} not found`);
    return found;
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update an incident' })
  @ApiResponse({ status: 200, type: CaseResponseDto })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateCaseDto,
    @ActorRef() actor: string | undefined,
  ): Promise<CaseResponseDto> {
    return this.casesService.update(id, dto, actor);
  }

  @Requires('case.manage')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete an incident (its questions become standalone)',
  })
  async remove(@Param('id') id: string): Promise<void> {
    await this.casesService.remove(id);
  }

  @Post(':id/subjects')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Add sources, workflows and Data Products the incident affects',
  })
  @ApiResponse({ status: 200, type: CaseResponseDto })
  addSubjects(
    @Param('id') id: string,
    @Body() dto: AddCaseSubjectsDto,
    @ActorRef() actor: string | undefined,
  ): Promise<CaseResponseDto> {
    return this.casesService.addSubjects(id, dto?.subjects, actor);
  }

  @Get(':id/dependents')
  @ApiOperation({
    summary:
      'Workflows and Data Products built on what the incident affects, and not on it themselves',
  })
  @ApiResponse({ status: 200, type: [CaseDependentDto] })
  dependents(@Param('id') id: string): Promise<CaseDependentDto[]> {
    return this.casesService.dependents(id);
  }

  @Delete(':id/subjects/:caseSubjectId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Take an affected object off the incident' })
  @ApiResponse({ status: 200, type: CaseResponseDto })
  removeSubject(
    @Param('id') id: string,
    @Param('caseSubjectId') caseSubjectId: string,
    @ActorRef() actor: string | undefined,
  ): Promise<CaseResponseDto> {
    return this.casesService.removeSubject(id, caseSubjectId, actor);
  }

  @Post(':id/evidence')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Attach an asset as evidence' })
  @ApiResponse({ status: 201, type: CaseEvidenceDto })
  addEvidence(
    @Param('id') id: string,
    @Body() dto: AddEvidenceDto,
  ): Promise<CaseEvidenceDto> {
    return this.casesService.addEvidence(id, dto);
  }

  @Patch(':id/evidence/:evidenceId')
  @ApiOperation({ summary: 'Update the note on an evidence row' })
  @ApiResponse({ status: 200, type: CaseEvidenceDto })
  patchEvidenceNote(
    @Param('id') id: string,
    @Param('evidenceId') evidenceId: string,
    @Body() dto: UpdateEvidenceNoteDto,
  ): Promise<CaseEvidenceDto> {
    return this.casesService.patchEvidenceNote(id, evidenceId, dto);
  }

  @Delete(':id/evidence/:evidenceId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove evidence from the incident' })
  async removeEvidence(
    @Param('id') id: string,
    @Param('evidenceId') evidenceId: string,
  ): Promise<void> {
    await this.casesService.removeEvidence(id, evidenceId);
  }

  @Post(':id/evidence/:evidenceId/findings')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Attach a finding to a piece of evidence' })
  @ApiResponse({ status: 201, type: CaseFindingDto })
  addFinding(
    @Param('id') id: string,
    @Param('evidenceId') evidenceId: string,
    @Body() dto: AddFindingDto,
  ): Promise<CaseFindingDto> {
    return this.casesService.addFinding(id, evidenceId, dto);
  }

  @Post(':id/findings')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Batch-attach findings (asset evidence rows are created as needed)',
  })
  @ApiResponse({ status: 200, type: AttachFindingsResponseDto })
  attachFindings(
    @Param('id') id: string,
    @Body() dto: AttachFindingsDto,
  ): Promise<AttachFindingsResponseDto> {
    return this.casesService.attachFindings(id, dto);
  }

  @Patch(':id/findings/:caseFindingId')
  @ApiOperation({ summary: 'Update the note on an incident finding' })
  @ApiResponse({ status: 200, type: CaseFindingDto })
  patchFindingNote(
    @Param('id') id: string,
    @Param('caseFindingId') caseFindingId: string,
    @Body() dto: UpdateCaseFindingNoteDto,
  ): Promise<CaseFindingDto> {
    return this.casesService.patchFindingNote(id, caseFindingId, dto);
  }

  @Delete(':id/findings/:caseFindingId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a finding from the incident' })
  async removeFinding(
    @Param('id') id: string,
    @Param('caseFindingId') caseFindingId: string,
  ): Promise<void> {
    await this.casesService.removeFinding(id, caseFindingId);
  }

  @Post(':id/inquiries')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Link inquiries to an incident (already-linked ones are ignored)',
  })
  @ApiResponse({ status: 200, type: CaseResponseDto })
  linkInquiries(
    @Param('id') id: string,
    @Body() dto: LinkInquiriesDto,
    @ActorRef() actor: string | undefined,
  ): Promise<CaseResponseDto> {
    return this.casesService.linkInquiries(id, dto, actor);
  }

  @Patch(':id/inquiries/:inquiryId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Turn automatic pulling of an inquiry's new matches on or off",
  })
  @ApiResponse({ status: 200, type: CaseResponseDto })
  setInquiryAutoPull(
    @Param('id') id: string,
    @Param('inquiryId') inquiryId: string,
    @Body() dto: SetInquiryAutoPullDto,
    @ActorRef() actor: string | undefined,
  ): Promise<CaseResponseDto> {
    // No global ValidationPipe runs here, so the boolean arrives as whatever
    // the client sent — including the string "true" from an older MCP session.
    return this.casesService.setInquiryAutoPull(
      id,
      inquiryId,
      dto.autoPull === true || String(dto.autoPull) === 'true',
      actor,
    );
  }

  @Delete(':id/inquiries/:inquiryId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Unlink an inquiry from an incident (the inquiry is untouched)',
  })
  @ApiResponse({ status: 200, type: CaseResponseDto })
  unlinkInquiry(
    @Param('id') id: string,
    @Param('inquiryId') inquiryId: string,
    @ActorRef() actor: string | undefined,
  ): Promise<CaseResponseDto> {
    return this.casesService.unlinkInquiry(id, inquiryId, actor);
  }

  @Requires('case.manage')
  @Post(':id/close')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Close an incident with a conclusion (archives linked inquiries)',
  })
  @ApiResponse({ status: 200, type: CloseCaseResponseDto })
  close(
    @Param('id') id: string,
    @Body() dto: CloseCaseDto,
    @ActorRef() actor: string | undefined,
  ): Promise<CloseCaseResponseDto> {
    return this.casesService.close(id, {
      ...dto,
      closedBy: dto.closedBy ?? actor,
    });
  }

  @Post(':id/pull')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Pull a question's matches into the incident as evidence",
  })
  @ApiResponse({ status: 200, type: PullFromInquiryResponseDto })
  pull(
    @Param('id') id: string,
    @Body() dto: PullFromInquiryDto,
    @ActorRef() actor: string | undefined,
  ): Promise<PullFromInquiryResponseDto> {
    return this.casesService.pullFromInquiry(id, dto, actor);
  }

  @Get(':id/graph')
  @ApiOperation({
    summary: 'Get the evidence neighbourhood graph for an incident',
  })
  @ApiQuery({ name: 'depth', required: false, type: Number })
  @ApiResponse({ status: 200, type: GraphResponseDto })
  graph(
    @Param('id') id: string,
    @Query('depth') depth?: string,
  ): Promise<GraphResponseDto> {
    const parsed = depth ? Number.parseInt(depth, 10) : 1;
    return this.casesService.getGraph(id, Number.isNaN(parsed) ? 1 : parsed);
  }
}
