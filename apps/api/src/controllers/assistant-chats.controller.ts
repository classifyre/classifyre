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
import { ASSISTANT_CHAT_SCOPES } from '@workspace/schemas/assistant';
import {
  AssistantChatDto,
  SaveAssistantChatDto,
} from '../assistant/assistant-chats.dto';
import { AssistantChatsService } from '../assistant/assistant-chats.service';
import { Requires, SignedInOnly } from '../identity/access.decorators';

/**
 * The assistant's conversations, kept for the person who held them. Never for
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
    summary: 'Your conversations with the assistant on one kind of page',
  })
  @ApiQuery({ name: 'scope', enum: ASSISTANT_CHAT_SCOPES, required: true })
  @ApiOkResponse({ type: [AssistantChatDto] })
  list(@Query('scope') scope: string): Promise<AssistantChatDto[]> {
    return this.chats.list(scope);
  }

  @Put(':id')
  @ApiOperation({
    summary: 'Keep a conversation',
    description:
      'Creates the conversation under this id, or brings it up to date. The id is chosen by the caller. Beyond 12 conversations per kind of page the least recently used go.',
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
      'Those of one kind of page, or all of them when no scope is given.',
  })
  @ApiQuery({ name: 'scope', enum: ASSISTANT_CHAT_SCOPES, required: false })
  @ApiNoContentResponse()
  clear(@Query('scope') scope?: string): Promise<void> {
    return this.chats.clear(scope);
  }
}
