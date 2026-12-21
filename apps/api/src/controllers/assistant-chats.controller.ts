import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import {
  AssistantChatDto,
  SaveAssistantChatDto,
} from '../assistant/assistant-chats.dto';
import { AssistantChatsService } from '../assistant/assistant-chats.service';
import { Requires, SignedInOnly } from '../identity/access.decorators';

/**
 * Conversations with the embedded chat, kept for the person who held them. Never for
 * visitors of a public workspace: nothing to keep them under.
 */
@ApiTags('Assistant chats')
@SignedInOnly()
@Requires('agent.use')
@Controller('assistant/chats')
export class AssistantChatsController {
  constructor(private readonly chats: AssistantChatsService) {}

  @Get()
  @ApiOperation({
    summary: 'Your conversations about one thing, most recent first',
  })
  @ApiQuery({
    name: 'subject',
    required: true,
    description:
      'The surface and the id of the thing, e.g. data-product:<uuid>.',
  })
  @ApiOkResponse({ type: [AssistantChatDto] })
  list(@Query('subject') subject: string): Promise<AssistantChatDto[]> {
    return this.chats.list(subject);
  }

  @Put(':id')
  @ApiOperation({
    summary: 'Keep a conversation',
    description:
      'Creates the conversation under this id, or brings it up to date. The id is chosen by the caller. Beyond 12 conversations about one thing the least recently used go.',
  })
  @ApiOkResponse({ type: AssistantChatDto })
  save(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SaveAssistantChatDto,
  ): Promise<AssistantChatDto> {
    return this.chats.save(id, body);
  }

  @Delete()
  @HttpCode(204)
  @ApiOperation({
    summary: 'Forget your conversations',
    description:
      'Those about one thing, or all of them when no subject is given.',
  })
  @ApiQuery({ name: 'subject', required: false })
  @ApiNoContentResponse()
  clear(@Query('subject') subject?: string): Promise<void> {
    return this.chats.clear(subject);
  }
}
