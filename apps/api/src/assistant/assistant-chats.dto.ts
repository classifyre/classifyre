import { ApiProperty } from '@nestjs/swagger';
import {
  ASSISTANT_CHAT_MAX_MESSAGES,
  type AssistantStoredMessage,
} from '@workspace/schemas/assistant';

// Swagger shapes for the kept conversations. A conversation is validated with
// `assistantStoredChatSchema` in the service — there is no global
// ValidationPipe, so the decorators here only describe the contract for the
// generated client.

const SUBJECT_DESCRIPTION =
  'What the conversation is about: the surface and the id of the thing, e.g. `data-product:<uuid>`.';

const MESSAGES_DESCRIPTION = `The transcript, oldest first, cut to the latest ${ASSISTANT_CHAT_MAX_MESSAGES} messages. Each message has an id, a role (user or assistant) and its content, and may carry the page changes the chat proposed and what became of them.`;

export class AssistantChatDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ description: SUBJECT_DESCRIPTION })
  subject!: string;

  @ApiProperty({ maxLength: 200 })
  title!: string;

  @ApiProperty({
    type: 'array',
    items: { type: 'object' },
    description: MESSAGES_DESCRIPTION,
  })
  messages!: AssistantStoredMessage[];

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;
}

export class SaveAssistantChatDto {
  @ApiProperty({ description: SUBJECT_DESCRIPTION })
  subject!: string;

  @ApiProperty({ minLength: 1, maxLength: 200 })
  title!: string;

  @ApiProperty({
    type: 'array',
    items: { type: 'object' },
    description: `${MESSAGES_DESCRIPTION} A conversation the person has not written in is refused.`,
  })
  messages!: AssistantStoredMessage[];
}
