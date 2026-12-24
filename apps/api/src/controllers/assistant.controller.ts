import { Body, Controller, Logger, Post, Res } from '@nestjs/common';
import {
  ApiBody,
  ApiOperation,
  ApiProduces,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';
import type { AssistantStreamEvent } from '@workspace/schemas/assistant';
import { ZodError } from 'zod';
import {
  AssistantService,
  AssistantStoppedError,
} from '../assistant/assistant.service';
import { BlockWhenPaused } from '../namespace/block-when-paused.decorator';
import { Requires } from '../identity/access.decorators';

@ApiTags('Assistant')
@Requires('agent.use')
@Controller('assistant')
export class AssistantController {
  private readonly logger = new Logger(AssistantController.name);

  constructor(private readonly assistantService: AssistantService) {}

  @BlockWhenPaused()
  @Post('respond')
  @ApiOperation({
    summary: 'Answer one message to the chat embedded in a page',
    description:
      'Takes what the page shows and the conversation. Streams one JSON object per line: each step while it is worked out (step, step_done), then the reply with the changes it proposes (reply), or an error. Closing the connection stops it.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['messages', 'context'],
      properties: {
        messages: {
          type: 'array',
          items: {
            type: 'object',
            required: ['role', 'content'],
            properties: {
              role: { type: 'string', enum: ['user', 'assistant'] },
              content: { type: 'string' },
            },
          },
        },
        context: { type: 'object' },
      },
    },
  })
  @ApiProduces('application/x-ndjson')
  @ApiResponse({ status: 200, description: 'Newline-delimited JSON events.' })
  async respond(
    @Body() body: unknown,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    // Written straight to the socket: compression would hold the steps back
    // until the answer is done, which is what the stream is there to avoid.
    reply.raw.writeHead(200, {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    });
    reply.hijack();

    const stop = new AbortController();
    reply.raw.on('close', () => {
      if (!reply.raw.writableEnded) stop.abort();
    });
    const send = (event: AssistantStreamEvent) => {
      if (!reply.raw.writableEnded)
        reply.raw.write(`${JSON.stringify(event)}\n`);
    };

    // A test run says nothing for minutes, and proxies close a silent
    // connection: an empty line is no event and keeps it open.
    const alive = setInterval(() => {
      if (!reply.raw.writableEnded) reply.raw.write('\n');
    }, 10_000);

    try {
      const response = await this.assistantService.respond(body, {
        emit: send,
        signal: stop.signal,
      });
      send({ type: 'reply', response });
    } catch (error) {
      if (!(error instanceof AssistantStoppedError)) {
        this.logger.warn(`Answer failed: ${String(error)}`);
        send({
          type: 'error',
          message:
            error instanceof ZodError
              ? 'The page sent something the chat cannot read.'
              : error instanceof Error && error.message
                ? error.message
                : 'The answer failed.',
        });
      }
    } finally {
      clearInterval(alive);
      if (!reply.raw.writableEnded) reply.raw.end();
    }
  }
}
