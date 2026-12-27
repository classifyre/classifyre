import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  GlossaryBaseType,
  GlossaryModelKind,
  GlossaryMultiplicity,
} from '@prisma/client';
import { MAX_PROPERTIES, MAX_READING } from '../glossary-model';

export const MODEL_KIND = {
  enum: GlossaryModelKind,
  enumName: 'GlossaryModelKind',
};
export const BASE_TYPE = {
  enum: GlossaryBaseType,
  enumName: 'GlossaryBaseType',
};

export class UpdateGlossaryPropertyDto {
  @ApiPropertyOptional({
    description: 'Made from `label` when left out. Small letters, digits, _.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(63)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  label?: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(2_000)
  description?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'Id or key of the business object or value type it holds. Give this or `baseType`.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  valueTerm?: string | null;

  @ApiPropertyOptional({ ...BASE_TYPE, nullable: true })
  @IsOptional()
  @IsEnum(GlossaryBaseType)
  baseType?: GlossaryBaseType | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '{object} belongs to {value}',
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_READING)
  reading?: string | null;

  @ApiPropertyOptional({
    enum: GlossaryMultiplicity,
    enumName: 'GlossaryMultiplicity',
    default: 'ONE',
  })
  @IsOptional()
  @IsEnum(GlossaryMultiplicity)
  multiplicity?: GlossaryMultiplicity;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  identifies?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  required?: boolean;
}

/** What a property is created from, also inside a new business object. */
export class NewGlossaryPropertyDto extends UpdateGlossaryPropertyDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  declare label: string;
}

export class CreateGlossaryPropertyDto extends NewGlossaryPropertyDto {
  @ApiPropertyOptional({
    enum: ['APPROVED', 'DRAFT'],
    default: 'APPROVED',
    description: '`DRAFT` puts it into the review queue as a proposal.',
  })
  @IsOptional()
  @IsIn(['APPROVED', 'DRAFT'])
  status?: 'APPROVED' | 'DRAFT';

  @ApiPropertyOptional({
    description:
      'An own verb from this object to another one that becomes the property; the relation is removed.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  relationId?: string;
}

/** What makes a concept more than a word; part of saving a term. */
export class TermModelDto {
  @ApiPropertyOptional({
    ...MODEL_KIND,
    nullable: true,
    description:
      'Concepts only: `OBJECT` (a kind of thing with properties) or `VALUE` (what a property holds). null makes it a word again.',
  })
  @IsOptional()
  @IsEnum(GlossaryModelKind)
  modelKind?: GlossaryModelKind | null;

  @ApiPropertyOptional({
    ...BASE_TYPE,
    nullable: true,
    description:
      'The plain type of a value type; null when its broader value type has one.',
  })
  @IsOptional()
  @IsEnum(GlossaryBaseType)
  valueBase?: GlossaryBaseType | null;

  @ApiPropertyOptional({
    type: [NewGlossaryPropertyDto],
    description:
      'Properties to add to a business object together with it. One that `identifies` is needed for approval.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_PROPERTIES)
  @ValidateNested({ each: true })
  @Type(() => NewGlossaryPropertyDto)
  properties?: NewGlossaryPropertyDto[];
}
