import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Severity } from '@prisma/client';
import {
  INCIDENT_SIGNAL_KINDS,
  INCIDENT_SUBJECT_TYPES,
  type IncidentSignalKind,
  type IncidentSubjectType,
} from '../incidents/incident-rules';

export const SUBJECT_STATES = ['failing', 'recovered', 'none'] as const;
export type SubjectState = (typeof SUBJECT_STATES)[number];

/** A source, workflow or Data Product an incident affects. */
export class CaseSubjectRefDto {
  @ApiProperty({ enum: INCIDENT_SUBJECT_TYPES })
  type!: IncidentSubjectType;

  @ApiProperty({ description: 'Its id' })
  id!: string;
}

export class AddCaseSubjectsDto {
  @ApiProperty({
    type: [CaseSubjectRefDto],
    description: 'What the incident affects; those already on it are ignored',
  })
  subjects!: CaseSubjectRefDto[];
}

/** Something that went wrong with it, one entry for as long as it lasts. */
export class CaseSignalDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ enum: INCIDENT_SIGNAL_KINDS })
  kind!: IncidentSignalKind;

  @ApiProperty({ enum: Severity })
  severity!: Severity;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description:
      'Counts and states: failures, reason, status, findings, usual. Never what a system answered.',
  })
  details!: Record<string, unknown>;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'The scan or page to look at, within the workspace',
  })
  path!: string | null;

  @ApiProperty({ description: 'How often it was seen while it lasted' })
  occurrences!: number;

  @ApiProperty()
  firstSeenAt!: Date;

  @ApiProperty()
  lastSeenAt!: Date;

  @ApiPropertyOptional({ type: Date, nullable: true })
  recoveredAt!: Date | null;
}

export class CaseSubjectDto {
  @ApiProperty({ description: 'The entry on the incident' })
  id!: string;

  @ApiProperty({ enum: INCIDENT_SUBJECT_TYPES })
  subjectType!: IncidentSubjectType;

  @ApiProperty({ description: 'The id of the object' })
  subjectId!: string;

  @ApiProperty()
  name!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'The type of a source, e.g. POSTGRESQL',
  })
  sourceType!: string | null;

  @ApiProperty({ description: 'It was deleted since' })
  missing!: boolean;

  @ApiProperty({
    enum: SUBJECT_STATES,
    description:
      'failing: something is wrong now; recovered: it was; none: nothing was seen',
  })
  state!: SubjectState;

  @ApiPropertyOptional({ type: String, nullable: true })
  addedBy!: string | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty({ type: [CaseSignalDto], description: 'Newest first' })
  signals!: CaseSignalDto[];
}

/** Built on something an incident affects, and not on the incident itself. */
export class CaseDependentDto {
  @ApiProperty({ enum: ['workflow', 'data_product'] })
  type!: IncidentSubjectType;

  @ApiProperty({ description: 'Its id' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'The health of a Data Product. A live one stays healthy until something measures it, also while its source is away.',
  })
  health!: string | null;

  @ApiProperty({
    type: CaseSubjectRefDto,
    description: 'The affected object it is built on, the nearest one',
  })
  on!: CaseSubjectRefDto;

  @ApiProperty({ description: 'The name of that object' })
  onName!: string;
}
