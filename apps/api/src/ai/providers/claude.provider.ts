import Anthropic, {
  APIConnectionError,
  AuthenticationError,
  NotFoundError,
  RateLimitError,
} from '@anthropic-ai/sdk';
import type {
  ContentBlockParam,
  MessageParam,
  TextBlock,
  Tool,
  ToolUseBlock,
} from '@anthropic-ai/sdk/resources/messages';
import {
  AiAuthError,
  AiModelNotFoundError,
  AiProviderError,
  AiRateLimitError,
} from '../errors';
import type {
  AiCompletionOptions,
  AiMessage,
  AiProviderResult,
  AiProviderRuntimeConfig,
  AiToolCall,
  AiToolDefinition,
  AiToolMessage,
  AiToolProviderResult,
  IAiProvider,
} from '../types';

// `options.temperature` is not sent: the Claude API no longer accepts sampling
// parameters (API version 2026-10-21, which the SDK uses since 1.0).
export class ClaudeProvider implements IAiProvider {
  async complete(
    messages: AiMessage[],
    config: AiProviderRuntimeConfig,
    options: AiCompletionOptions,
  ): Promise<AiProviderResult> {
    const client = new Anthropic({
      apiKey: config.apiKey,
      timeout: options.timeoutMs ?? 30 * 60 * 1000,
    });

    const systemParts = messages.filter((m) => m.role === 'system');
    const system = systemParts.map((m) => m.content).join('\n\n') || undefined;

    const claudeMessages: MessageParam[] = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      }));

    // Anthropic requires at least one user message and messages must alternate.
    // If the array is empty or starts with assistant, prepend a sentinel.
    if (
      claudeMessages.length === 0 ||
      claudeMessages[0]?.role === 'assistant'
    ) {
      claudeMessages.unshift({ role: 'user', content: '.' });
    }

    try {
      const response = await client.messages.create({
        model: config.model,
        max_tokens: options.maxTokens ?? 4096,
        ...(system !== undefined ? { system } : {}),
        messages: claudeMessages,
      });

      const textBlock = response.content.find(
        (b): b is TextBlock => b.type === 'text',
      );
      return {
        text: textBlock?.text ?? '',
        usage: response.usage
          ? {
              inputTokens: response.usage.input_tokens ?? 0,
              outputTokens: response.usage.output_tokens ?? 0,
            }
          : null,
      };
    } catch (err) {
      throw mapClaudeError(err);
    }
  }

  async completeWithTools(
    messages: AiToolMessage[],
    tools: AiToolDefinition[],
    config: AiProviderRuntimeConfig,
    options: AiCompletionOptions,
  ): Promise<AiToolProviderResult> {
    const client = new Anthropic({
      apiKey: config.apiKey,
      timeout: options.timeoutMs ?? 30 * 60 * 1000,
    });

    const system =
      messages
        .filter((m) => m.role === 'system')
        .map((m) => m.content)
        .join('\n\n') || undefined;

    const claudeMessages: MessageParam[] = [];
    for (const m of messages) {
      if (m.role === 'system') continue;
      if (m.role === 'tool') {
        const block: ContentBlockParam = {
          type: 'tool_result',
          tool_use_id: m.toolCallId,
          content: m.content,
        };
        const prev = claudeMessages[claudeMessages.length - 1];
        if (prev && prev.role === 'user' && Array.isArray(prev.content)) {
          prev.content.push(block);
        } else {
          claudeMessages.push({ role: 'user', content: [block] });
        }
        continue;
      }
      if (m.role === 'assistant' && m.toolCalls?.length) {
        const blocks: ContentBlockParam[] = [];
        if (m.content) blocks.push({ type: 'text', text: m.content });
        for (const tc of m.toolCalls) {
          blocks.push({
            type: 'tool_use',
            id: tc.id,
            name: tc.name,
            input: tc.arguments ?? {},
          });
        }
        claudeMessages.push({ role: 'assistant', content: blocks });
        continue;
      }
      claudeMessages.push({ role: m.role, content: m.content });
    }

    if (
      claudeMessages.length === 0 ||
      claudeMessages[0]?.role === 'assistant'
    ) {
      claudeMessages.unshift({ role: 'user', content: '.' });
    }

    const claudeTools: Tool[] = tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: {
        type: 'object',
        ...(t.parameters as Record<string, unknown>),
      },
    }));

    try {
      const response = await client.messages.create({
        model: config.model,
        max_tokens: options.maxTokens ?? 4096,
        ...(system !== undefined ? { system } : {}),
        messages: claudeMessages,
        ...(claudeTools.length > 0 ? { tools: claudeTools } : {}),
      });

      const text = response.content
        .filter((b): b is TextBlock => b.type === 'text')
        .map((b) => b.text)
        .join('\n');
      const toolCalls: AiToolCall[] = response.content
        .filter((b): b is ToolUseBlock => b.type === 'tool_use')
        .map((b) => ({
          id: b.id,
          name: b.name,
          arguments:
            b.input && typeof b.input === 'object' && !Array.isArray(b.input)
              ? (b.input as Record<string, unknown>)
              : {},
        }));

      return {
        text,
        toolCalls,
        usage: response.usage
          ? {
              inputTokens: response.usage.input_tokens ?? 0,
              outputTokens: response.usage.output_tokens ?? 0,
            }
          : null,
      };
    } catch (err) {
      throw mapClaudeError(err);
    }
  }
}

function mapClaudeError(err: unknown): Error {
  if (err instanceof AuthenticationError) {
    return new AiAuthError(
      `Claude authentication failed. Check the API key in AI provider settings. (${err.message})`,
    );
  }
  if (err instanceof RateLimitError) {
    return new AiRateLimitError(
      `Claude rate limit reached. Retry later. (${err.message})`,
    );
  }
  if (err instanceof NotFoundError) {
    return new AiModelNotFoundError(`Claude model not found. (${err.message})`);
  }
  if (err instanceof APIConnectionError) {
    return new AiProviderError(
      `Could not connect to Anthropic API. (${err.message})`,
    );
  }
  if (err instanceof Anthropic.APIError) {
    return new AiProviderError(err.message, err.status);
  }
  return err instanceof Error
    ? new AiProviderError(err.message)
    : new AiProviderError(String(err));
}
