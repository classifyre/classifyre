import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { Prisma, type AssistantChat } from '@prisma/client';
import {
  ASSISTANT_CHAT_MAX_MESSAGES,
  ASSISTANT_CHAT_MAX_PER_SUBJECT,
  ASSISTANT_CHAT_MAX_SIZE,
  assistantChatSubjectSchema,
  assistantStoredChatSchema,
  keepUndoSnapshots,
} from '@workspace/schemas/assistant';
import { ActorContextService } from '../identity/actor-context.service';
import { AuthenticationError } from '../identity/identity.service';
import { throwAuthenticationError } from '../identity/signed-in-request';
import { PrismaService } from '../prisma.service';
import type { AssistantChatDto } from './assistant-chats.dto';

/**
 * A person's conversations with the chat embedded in a page, one list per
 * subject (the thing they were about). Kept per user by IAM actor
 * reference, like saved queries: nobody ever sees or changes another's. A
 * foreign id answers 404 exactly like a missing one, so ids are not enumerable.
 */
@Injectable()
export class AssistantChatsService {
  private readonly logger = new Logger(AssistantChatsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly actors: ActorContextService,
  ) {}

  /** The latest conversations about one subject, most recent first. */
  async list(subject: string): Promise<AssistantChatDto[]> {
    const rows = await this.prisma.assistantChat.findMany({
      where: { actorRef: this.person(), subject: parseSubject(subject) },
      orderBy: { updatedAt: 'desc' },
      take: ASSISTANT_CHAT_MAX_PER_SUBJECT,
    });
    return rows.flatMap((row) => this.readable(row));
  }

  /** Create the conversation, or bring the one with this id up to date. */
  async save(id: string, input: unknown): Promise<AssistantChatDto> {
    const actorRef = this.person();
    const parsed = assistantStoredChatSchema.safeParse(input);
    if (!parsed.success) {
      throw new BadRequestException(
        `This is not a conversation the assistant can keep: ${parsed.error.issues
          .slice(0, 3)
          .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
          .join('; ')}`,
      );
    }
    const chat = parsed.data;

    const messages = keepUndoSnapshots(
      chat.messages.slice(-ASSISTANT_CHAT_MAX_MESSAGES),
    );
    const data = {
      subject: chat.subject,
      title: chat.title,
      messages: messages as unknown as Prisma.InputJsonValue,
    };
    // Undo is the first thing to go: the conversation itself is kept.
    if (JSON.stringify(data).length > ASSISTANT_CHAT_MAX_SIZE) {
      data.messages = keepUndoSnapshots(
        messages,
        0,
      ) as unknown as Prisma.InputJsonValue;
    }
    if (JSON.stringify(data).length > ASSISTANT_CHAT_MAX_SIZE) {
      throw new PayloadTooLargeException(
        'This conversation is too long to keep.',
      );
    }

    const row = await this.write(id, actorRef, data);
    await this.dropOldest(actorRef, chat.subject);
    return this.readable(row)[0];
  }

  /** Forget the conversations about one subject, or all of them. */
  async clear(subject?: string): Promise<void> {
    await this.prisma.assistantChat.deleteMany({
      where: {
        actorRef: this.person(),
        ...(subject ? { subject: parseSubject(subject) } : {}),
      },
    });
  }

  /**
   * Update the person's own conversation, else create it. Never `upsert` on the
   * id alone: another person who chose the same id in between would be
   * overwritten. Their row is not ours, so it answers 404 like a missing one.
   */
  private async write(
    id: string,
    actorRef: string,
    data: Omit<Prisma.AssistantChatUncheckedCreateInput, 'id' | 'actorRef'>,
  ): Promise<AssistantChat> {
    const { count } = await this.prisma.assistantChat.updateMany({
      where: { id, actorRef },
      data,
    });
    if (count > 0) {
      return this.prisma.assistantChat.findFirstOrThrow({
        where: { id, actorRef },
      });
    }
    try {
      return await this.prisma.assistantChat.create({
        data: { id, actorRef, ...data },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new NotFoundException('No such conversation.');
      }
      throw error;
    }
  }

  /** Beyond the newest few, the least recently used conversations go. */
  private async dropOldest(actorRef: string, subject: string): Promise<void> {
    const stale = await this.prisma.assistantChat.findMany({
      where: { actorRef, subject },
      orderBy: { updatedAt: 'desc' },
      skip: ASSISTANT_CHAT_MAX_PER_SUBJECT,
      select: { id: true },
    });
    if (stale.length === 0) return;
    await this.prisma.assistantChat.deleteMany({
      where: { id: { in: stale.map((row) => row.id) } },
    });
  }

  /**
   * A row that no longer fits what is kept today (written by an older version,
   * or damaged) is left out rather than handed to the chat.
   */
  private readable(row: AssistantChat): AssistantChatDto[] {
    const stored = assistantStoredChatSchema.safeParse(row);
    if (!stored.success) {
      this.logger.warn(`Skipping unreadable assistant chat ${row.id}.`);
      return [];
    }
    return [
      {
        id: row.id,
        ...stored.data,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      },
    ];
  }

  /**
   * Who owns what is kept: a signed-in person. A visitor of a public workspace
   * has no reference — keeping their chat would put every visitor's in one
   * shared pool.
   */
  private person(): string {
    const actorRef = this.actors.current().ref;
    if (!actorRef) {
      throwAuthenticationError(
        new AuthenticationError(
          'Sign in to keep your conversations.',
          'SIGN_IN_REQUIRED',
        ),
      );
    }
    return actorRef;
  }
}

function parseSubject(subject: string): string {
  const parsed = assistantChatSubjectSchema.safeParse(subject);
  if (!parsed.success) {
    throw new BadRequestException(
      `"${subject}" is not a conversation subject.`,
    );
  }
  return parsed.data;
}
