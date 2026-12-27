import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import {
  GlossaryBaseType,
  GlossaryModelKind,
  GlossaryMultiplicity,
  GlossaryOrigin,
  GlossaryStatus,
} from '@prisma/client';
import { GlossarySchemeRefDto } from './glossary.dto';
import { BASE_TYPE, MODEL_KIND } from './glossary-property.dto';

export class ModelTermRefDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  key: string;

  @ApiProperty()
  term: string;

  @ApiProperty({ ...MODEL_KIND, nullable: true })
  modelKind: GlossaryModelKind | null;

  @ApiProperty({ enum: GlossaryStatus })
  status: GlossaryStatus;

  @ApiProperty({ type: GlossarySchemeRefDto, nullable: true })
  scheme: GlossarySchemeRefDto | null;
}

export class GlossaryPropertyDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ description: 'What files and agents call it: `ordered_by`.' })
  name: string;

  @ApiProperty()
  label: string;

  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ApiProperty({
    type: ModelTermRefDto,
    nullable: true,
    description:
      'The business object or value type it holds; null when it holds a plain type.',
  })
  valueTerm: ModelTermRefDto | null;

  @ApiProperty({ ...BASE_TYPE, nullable: true })
  baseType: GlossaryBaseType | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '`{object} belongs to {value}`; null reads "has".',
  })
  reading: string | null;

  @ApiProperty({ example: 'Customer belongs to Region' })
  readsAs: string;

  @ApiProperty({
    enum: GlossaryMultiplicity,
    enumName: 'GlossaryMultiplicity',
    description: 'How many values one object has.',
  })
  multiplicity: GlossaryMultiplicity;

  @ApiProperty({ description: 'It tells one object from another.' })
  identifies: boolean;

  @ApiProperty()
  required: boolean;

  @ApiProperty({
    enum: GlossaryStatus,
    description: '`DRAFT` is a proposal that waits in the review queue.',
  })
  status: GlossaryStatus;

  @ApiProperty({ enum: GlossaryOrigin })
  origin: GlossaryOrigin;

  @ApiProperty({ type: String, nullable: true })
  createdBy: string | null;

  @ApiProperty({
    type: ModelTermRefDto,
    nullable: true,
    description:
      'The object it belongs to, when that is another one: a broader object it is inherited from, or in `usedBy` the object that has it.',
  })
  from: ModelTermRefDto | null;

  @ApiProperty({
    type: [String],
    description:
      'Rules an imported file gives, as they are written there. They are kept and exported again, never run.',
  })
  rules: string[];
}

export class TermPropertiesDto {
  @ApiProperty({ type: ModelTermRefDto })
  term: ModelTermRefDto;

  @ApiProperty({
    description:
      'An approved property says what makes one of them that one. Needed for approval.',
  })
  identified: boolean;

  @ApiProperty({
    ...BASE_TYPE,
    nullable: true,
    description:
      'Of a value type: its own plain type or that of a broader one.',
  })
  baseType: GlossaryBaseType | null;

  @ApiProperty({
    type: [String],
    description:
      'Rules an imported file gives, as they are written there. They are kept and exported again, never run.',
  })
  rules: string[];

  @ApiProperty({
    type: [GlossaryPropertyDto],
    description: 'Its own first, then what it inherits (`from`).',
  })
  properties: GlossaryPropertyDto[];

  @ApiProperty({
    type: [GlossaryPropertyDto],
    description: 'Properties of business objects that hold this term.',
  })
  usedBy: GlossaryPropertyDto[];
}

export class ModelObjectDto extends ModelTermRefDto {
  @ApiProperty({ type: String, nullable: true })
  definition: string | null;

  @ApiProperty({ enum: GlossaryOrigin })
  origin: GlossaryOrigin;

  @ApiProperty()
  identified: boolean;

  @ApiProperty({ type: [ModelTermRefDto] })
  broader: ModelTermRefDto[];

  @ApiProperty({ type: [GlossaryPropertyDto] })
  properties: GlossaryPropertyDto[];
}

export class ModelValueTypeDto extends ModelTermRefDto {
  @ApiProperty({ type: String, nullable: true })
  definition: string | null;

  @ApiProperty({ ...BASE_TYPE, nullable: true })
  baseType: GlossaryBaseType | null;
}

export class GlossaryModelDto {
  @ApiProperty({
    description: 'Business objects there are; `objects` has at most 1,000.',
  })
  total: number;

  @ApiProperty({ type: [ModelObjectDto] })
  objects: ModelObjectDto[];

  @ApiProperty({ type: [ModelValueTypeDto] })
  valueTypes: ModelValueTypeDto[];
}

export class GlossaryModelQueryDto {
  @ApiPropertyOptional({ description: 'Id or key of a scheme; all without.' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  scheme?: string;
}
