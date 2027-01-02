import {
  ApiProperty,
  ApiPropertyOptional,
  type ApiPropertyOptions,
} from '@nestjs/swagger';
import {
  TAG_ASSIGNERS,
  TAG_PLACES,
  type TagAssigner,
  type TagPlace,
} from '@workspace/schemas/tag-values';

/** Any JSON value; the tag decides which. */
const ANY_VALUE: ApiPropertyOptions = {
  description:
    'true for a label, the key of a choice, a list of keys for several choices, text, a number, true or false, or an object.',
  nullable: true,
  oneOf: [
    { type: 'boolean' },
    { type: 'string' },
    { type: 'number' },
    { type: 'array', items: { type: 'string' } },
    { type: 'object', additionalProperties: true },
  ],
};

export class TagTargetDto {
  @ApiProperty({ enum: TAG_PLACES, enumName: 'TagPlace' })
  type!: TagPlace;

  @ApiPropertyOptional({ description: 'asset and column' })
  assetId?: string;

  @ApiPropertyOptional({
    description: 'column: its name, exactly as the scan recorded it',
  })
  column?: string;

  @ApiPropertyOptional({ description: 'data_product' })
  dataProductId?: string;

  @ApiPropertyOptional({ description: 'link: the asset it starts at' })
  fromId?: string;

  @ApiPropertyOptional({ description: 'link: the asset it ends at' })
  toId?: string;

  @ApiPropertyOptional({ description: 'link: its relation, such as FEEDS' })
  relation?: string;
}

export class SetTagDto {
  @ApiProperty({ type: TagTargetDto })
  target!: TagTargetDto;

  @ApiProperty(ANY_VALUE)
  value!: unknown;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description:
      'updatedAt of the value set by a person as you saw it, or null if there was none. The answer is 409 if somebody changed it since. Left out: no such check.',
  })
  seenUpdatedAt?: string | null;
}

export class TagPersonDto {
  @ApiProperty()
  ref!: string;

  @ApiProperty()
  name!: string;
}

export class TagSourceDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;
}

/** What one author says: a person, a source's notebook, or a rule. */
export class TagSaidDto {
  @ApiProperty({ enum: ['person', 'scan', 'rule'] })
  origin!: 'person' | 'scan' | 'rule';

  @ApiProperty({
    description: 'A person removed the tag here. Then there is no value.',
  })
  removed!: boolean;

  @ApiProperty(ANY_VALUE)
  value!: unknown;

  @ApiProperty({
    description:
      'The value is there, but it is free text you may not read (finding.content).',
  })
  hidden!: boolean;

  @ApiProperty({
    description:
      'False: the tag was changed and no longer allows this value or place. It stays, and cannot be set again.',
  })
  valid!: boolean;

  @ApiPropertyOptional({ type: TagPersonDto, nullable: true })
  by!: TagPersonDto | null;

  @ApiPropertyOptional({
    type: TagSourceDto,
    nullable: true,
    description: 'scan: the source whose notebook says so',
  })
  source!: TagSourceDto | null;

  @ApiProperty()
  updatedAt!: Date;
}

export class TagUsesDto {
  @ApiProperty({ description: 'Places with a value of this tag that counts' })
  total!: number;
  @ApiProperty()
  asset!: number;
  @ApiProperty()
  column!: number;
  @ApiProperty()
  data_product!: number;
  @ApiProperty()
  link!: number;
}

export class TagSummaryDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ description: 'What notebooks and filters use' })
  key!: string;

  @ApiProperty()
  name!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  description!: string | null;

  @ApiProperty({ description: 'False: nothing new can be set' })
  isActive!: boolean;

  @ApiPropertyOptional({
    nullable: true,
    type: 'object',
    additionalProperties: true,
    description:
      'What the tag may hold (TagValueDefinition). Null: any text, as before tags had kinds.',
  })
  value!: Record<string, unknown> | null;

  @ApiProperty({ enum: TAG_PLACES, enumName: 'TagPlace', isArray: true })
  appliesTo!: TagPlace[];

  @ApiProperty({ enum: TAG_ASSIGNERS })
  assignableBy!: TagAssigner;

  @ApiProperty()
  reportsFinding!: boolean;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'The protection level of the columns it is on',
  })
  level!: string | null;
}

export class TagListItemDto extends TagSummaryDto {
  @ApiProperty({ type: TagUsesDto })
  uses!: TagUsesDto;
}

export class TagOnDto {
  @ApiProperty({ type: TagSummaryDto })
  tag!: TagSummaryDto;

  @ApiProperty({ type: TagTargetDto })
  target!: TagTargetDto;

  @ApiProperty({ type: TagSaidDto, description: 'The one that counts' })
  counts!: TagSaidDto;

  @ApiProperty({
    type: TagSaidDto,
    isArray: true,
    description: 'What others say here, in the order they would count',
  })
  others!: TagSaidDto[];

  @ApiProperty({ description: 'Whether you may set or remove it here' })
  mayChange!: boolean;
}

export class TagsOnDto {
  @ApiProperty({
    type: TagOnDto,
    isArray: true,
    description: 'For an asset also the tags of its columns',
  })
  items!: TagOnDto[];

  @ApiProperty({
    description:
      'Whether you may set tags here. Tags only owners and stewards may set need more: see mayChange and mayGovern.',
  })
  mayTag!: boolean;

  @ApiProperty({
    description: 'Whether you may also set tags for owners and stewards only',
  })
  mayGovern!: boolean;
}
