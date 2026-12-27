import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AccessArea } from '../identity/access.decorators';
import { ActorRef } from '../identity/actor-ref.decorator';
import {
  GlossaryModelDto,
  GlossaryModelQueryDto,
  GlossaryPropertyDto,
  TermPropertiesDto,
} from './dto/glossary-model.dto';
import {
  CreateGlossaryPropertyDto,
  UpdateGlossaryPropertyDto,
} from './dto/glossary-property.dto';
import { DeleteGlossaryTermResponseDto } from './dto/glossary.dto';
import { GlossaryModelService } from './glossary-model.service';

/** Business objects and their properties (docs/prd/semantic_layer/03 §6). */
@ApiTags('glossary')
@AccessArea({ view: 'glossary.view', change: 'glossary.edit' })
// The API has no global one: without it the limits of the DTOs are only words.
@UsePipes(new ValidationPipe({ transform: true }))
@Controller('glossary')
export class GlossaryModelController {
  constructor(private readonly model: GlossaryModelService) {}

  @Get('model')
  @ApiOperation({
    summary: 'Business objects with their properties, and value types',
  })
  @ApiOkResponse({ type: GlossaryModelDto })
  overview(@Query() query: GlossaryModelQueryDto): Promise<GlossaryModelDto> {
    return this.model.model(query.scheme || undefined);
  }

  @Get('terms/:idOrKey/properties')
  @ApiOperation({
    summary: 'Properties of a business object, with the inherited ones marked',
  })
  @ApiOkResponse({ type: TermPropertiesDto })
  properties(@Param('idOrKey') idOrKey: string): Promise<TermPropertiesDto> {
    return this.model.properties(idOrKey);
  }

  @Post('terms/:idOrKey/properties')
  @ApiOperation({ summary: 'Add a property to a business object' })
  @ApiOkResponse({ type: GlossaryPropertyDto })
  create(
    @Param('idOrKey') idOrKey: string,
    @Body() body: CreateGlossaryPropertyDto,
    @ActorRef() actor?: string,
  ): Promise<GlossaryPropertyDto> {
    return this.model.create(idOrKey, {
      ...body,
      origin: 'OPERATOR',
      actor: actor ?? 'operator',
    });
  }

  @Patch('terms/:idOrKey/properties/:propertyId')
  @ApiOperation({ summary: 'Change a property' })
  @ApiOkResponse({ type: GlossaryPropertyDto })
  update(
    @Param('idOrKey') idOrKey: string,
    @Param('propertyId') propertyId: string,
    @Body() body: UpdateGlossaryPropertyDto,
    @ActorRef() actor?: string,
  ): Promise<GlossaryPropertyDto> {
    return this.model.update(idOrKey, propertyId, body, actor ?? 'operator');
  }

  @Delete('terms/:idOrKey/properties/:propertyId')
  @ApiOperation({ summary: 'Remove a property' })
  @ApiOkResponse({ type: DeleteGlossaryTermResponseDto })
  remove(
    @Param('idOrKey') idOrKey: string,
    @Param('propertyId') propertyId: string,
    @ActorRef() actor?: string,
  ) {
    return this.model.remove(idOrKey, propertyId, actor ?? 'operator');
  }
}
