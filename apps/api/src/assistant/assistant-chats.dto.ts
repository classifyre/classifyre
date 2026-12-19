import { ApiProperty } from '@nestjs/swagger';
import {
  ASSISTANT_CHAT_MAX_MESSAGES,
  ASSISTANT_CHAT_SCOPES,
  type AssistantChatScope,
  type AssistantStoredChat,
  type AssistantStoredMessage,
} from '@workspace/schemas/assistant';

// Swagger shapes for the kept conversations. A conversation is validated with
// `assistantStoredChatSchema` in the service — there is no global
// ValidationPipe, so the decorators here only describe the contract for the
// generated client.

const SCOPE_DESCRIPTION =
  'The kind of page the conversation was held on. Create and edit of a Data Product share `data-product`.';

const MESSAGES_DESCRIPTION = `The transcript, oldest first, cut to the latest ${ASSISTANT_CHAT_MAX_MESSAGES} messages. Each message has an id, a role (user or assistant) and its content, and may carry the page changes the assistant proposed.`;

const PENDING_DESCRIPTION =
  'A proposed page change still waiting for the person to apply or decline it. Any other pending operation is not kept.';

export class AssistantChatDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: ASSISTANT_CHAT_SCOPES, description: SCOPE_DESCRIPTION })
  scope!: AssistantChatScope;

  @ApiProperty({ maxLength: 200 })
  title!: string;

  @ApiProperty({
    type: 'array',
    items: { type: 'object' },
    description: MESSAGES_DESCRIPTION,
  })
  messages!: AssistantStoredMessage[];

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    nullable: true,
    description: PENDING_DESCRIPTION,
  })
  pendingConfirmation!: AssistantStoredChat['pendingConfirmation'];

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;
}

export class SaveAssistantChatDto {
  @ApiProperty({ enum: ASSISTANT_CHAT_SCOPES, description: SCOPE_DESCRIPTION })
  scope!: AssistantChatScope;

  @ApiProperty({ minLength: 1, maxLength: 200 })
  title!: string;

  @ApiProperty({
    type: 'array',
    items: { type: 'object' },
    description: `${MESSAGES_DESCRIPTION} A conversation with nothing but the greeting is refused.`,
  })
  messages!: AssistantStoredMessage[];

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    nullable: true,
    description: PENDING_DESCRIPTION,
  })
  pendingConfirmation!: AssistantStoredChat['pendingConfirmation'];
}
