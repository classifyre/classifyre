import {
  type ArgumentsHost,
  Body,
  Catch,
  Controller,
  Delete,
  type ExceptionFilter,
  Get,
  Headers,
  HttpCode,
  HttpException,
  NotAcceptableException,
  Param,
  Post,
  Put,
  Query,
  Res,
  UnsupportedMediaTypeException,
  UseFilters,
} from '@nestjs/common';
import {
  ApiBody,
  ApiExcludeEndpoint,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';
import { Requires, SignedInOnly } from '../identity/access.decorators';
import { ReadsOnly } from '../reads-only.decorator';
import { OSSIE_MEDIA_TYPE, OSSIE_VERSION } from '../standards/ossie';
import {
  OssieModelListDto,
  OssieServerConfigDto,
  OssieValidationDto,
} from './ossie-api.dto';
import { OssieApiService } from './ossie-api.service';

/** `0.3` of `0.3.0.dev0`: what the media type names. */
const SPEC_LINE = OSSIE_VERSION.split('.').slice(0, 2).join('.');
const PROBLEM_TYPE = 'application/problem+json';

/** Errors as RFC 9457 describes them, which is what this API promises. */
@Catch(HttpException)
export class OssieProblemFilter implements ExceptionFilter<HttpException> {
  catch(exception: HttpException, host: ArgumentsHost): void {
    const status = exception.getStatus();
    const said = exception.getResponse();
    const { message, error } = (
      typeof said === 'object' ? said : { message: said }
    ) as { message?: string | string[]; error?: string };
    const detail = Array.isArray(message) ? message.join(' ') : message;
    void host
      .switchToHttp()
      .getResponse<FastifyReply>()
      .status(status)
      .header('Content-Type', PROBLEM_TYPE)
      .send(
        JSON.stringify({
          title: error ?? detail ?? exception.message,
          status,
          ...(detail ? { detail } : {}),
        }),
      );
  }
}

/** Whether somebody who asks for this takes a 0.3 model. */
export function takesModel(accept: string | undefined): boolean {
  if (!accept?.trim()) return true;
  return accept.split(',').some((range) => {
    const [type, ...parameters] = range
      .split(';')
      .map((part) => part.trim().toLowerCase());
    if (parameters.some((one) => /^q\s*=\s*0(\.0*)?$/.test(one))) return false;
    if (type === '*/*' || type === 'application/*') return true;
    if (type !== OSSIE_MEDIA_TYPE) return false;
    const version = parameters.find((one) => one.startsWith('version='));
    return (
      !version ||
      version.slice('version='.length).replace(/"/g, '') === SPEC_LINE
    );
  });
}

/** Which of the copies somebody has is still right. */
const hasCurrent = (ifNoneMatch: string | undefined, etag: string) =>
  ifNoneMatch !== undefined &&
  ifNoneMatch
    .split(',')
    .map((one) => one.trim().replace(/^W\//, ''))
    .some((one) => one === '*' || one === etag);

/**
 * Apache Ossie's REST API, its reading half, below the address of a workspace
 * (docs/prd/semantic_layer/04 §6). Upstream calls it beta, and so do we.
 * Writing answers 405: publishing metrics stays a step of a person.
 */
@ApiTags('ossie')
@SignedInOnly()
@Requires('data_product.view')
@UseFilters(OssieProblemFilter)
@Controller('ossie')
export class OssieApiController {
  constructor(private readonly models: OssieApiService) {}

  @Get('config')
  @ApiOperation({ summary: 'What this Ossie API supports (beta)' })
  @ApiOkResponse({ type: OssieServerConfigDto })
  config(): OssieServerConfigDto {
    return {
      api_versions: ['v1'],
      spec_versions: [OSSIE_VERSION],
      media_types: [OSSIE_MEDIA_TYPE],
      features: ['models', 'validate'],
    };
  }

  @Get('v1/models')
  @ApiOperation({
    summary: 'One model per Data Product with metrics you may see (beta)',
  })
  @ApiQuery({ name: 'page_size', required: false, type: Number })
  @ApiQuery({ name: 'page_token', required: false })
  @ApiQuery({ name: 'name_contains', required: false })
  @ApiOkResponse({ type: OssieModelListDto })
  list(
    @Query('page_size') page_size?: string,
    @Query('page_token') page_token?: string,
    @Query('name_contains') name_contains?: string,
  ): Promise<OssieModelListDto> {
    return this.models.list({ page_size, page_token, name_contains });
  }

  @Get('v1/models/:name')
  @ApiOperation({
    summary: 'The published metrics of a Data Product as an Ossie model (beta)',
  })
  @ApiHeader({ name: 'If-None-Match', required: false })
  @ApiOkResponse({
    description: 'The model, without what you may not see.',
    content: { [OSSIE_MEDIA_TYPE]: { schema: { type: 'object' } } },
  })
  async model(
    @Param('name') name: string,
    @Headers('accept') accept: string | undefined,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    if (!takesModel(accept)) {
      throw new NotAcceptableException(
        `Models are served as ${OSSIE_MEDIA_TYPE}; version="${SPEC_LINE}".`,
      );
    }
    const isUnchanged = (entityVersion: string) =>
      hasCurrent(ifNoneMatch, `"${entityVersion}"`);
    const { document, entityVersion } = await this.models.model(name, {
      isRead: (version) =>
        reply.request.method !== 'HEAD' && !isUnchanged(version),
    });
    void reply
      .header('Ossie-Entity-Version', entityVersion)
      .header('ETag', `"${entityVersion}"`)
      // What it says depends on who asks.
      .header('Cache-Control', 'private, no-cache')
      .header('Vary', 'Accept, Authorization');
    if (isUnchanged(entityVersion)) {
      void reply.status(304).send();
      return;
    }
    void reply
      .header('Content-Type', `${OSSIE_MEDIA_TYPE}; version="${SPEC_LINE}"`)
      // As text it would get a charset, which JSON has none of.
      .send(Buffer.from(JSON.stringify(document)));
  }

  @Post('v1/validate')
  @ReadsOnly()
  @HttpCode(200)
  @ApiOperation({
    summary: 'What is wrong with an Ossie model; nothing is stored (beta)',
  })
  @ApiBody({
    description: 'The document, as JSON.',
    schema: { type: 'object' },
  })
  @ApiOkResponse({ type: OssieValidationDto })
  validate(
    @Body() body: unknown,
    @Headers('content-type') type: string | undefined,
  ): OssieValidationDto {
    // Media types are written in any case (RFC 9110).
    const sent = (type ?? '').split(';')[0].trim().toLowerCase();
    if (![OSSIE_MEDIA_TYPE, 'application/json'].includes(sent)) {
      throw new UnsupportedMediaTypeException(
        `Send the document as ${OSSIE_MEDIA_TYPE}.`,
      );
    }
    return this.models.validate(body);
  }

  // Without these three a program would read "not found" for a model that is
  // there.
  @Post('v1/models')
  @ReadsOnly()
  @ApiExcludeEndpoint()
  create(@Res({ passthrough: true }) reply: FastifyReply): never {
    return refuseWriting(reply);
  }

  @Put('v1/models/:name')
  @ReadsOnly()
  @ApiExcludeEndpoint()
  replace(@Res({ passthrough: true }) reply: FastifyReply): never {
    return refuseWriting(reply);
  }

  @Delete('v1/models/:name')
  @ReadsOnly()
  @ApiExcludeEndpoint()
  remove(@Res({ passthrough: true }) reply: FastifyReply): never {
    return refuseWriting(reply);
  }
}

function refuseWriting(reply: FastifyReply): never {
  void reply.header('Allow', 'GET, HEAD');
  throw new HttpException(
    {
      error: 'Method Not Allowed',
      message:
        'Models are only read here. Metrics are changed and published on their Data Product.',
    },
    405,
  );
}
