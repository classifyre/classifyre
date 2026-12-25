import { GoogleGenAI } from '@google/genai';
import {
  AiAuthError,
  AiModelNotFoundError,
  AiProviderError,
  AiQuotaExhaustedError,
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

// The SDK defaults to `v1` since version 3. The `-latest` aliases and some
// preview models, which a workspace can configure, exist only on `v1beta`.
const GEMINI_API_VERSION = 'v1beta';

export class GeminiProvider implements IAiProvider {
  async complete(
    messages: AiMessage[],
    config: AiProviderRuntimeConfig,
    options: AiCompletionOptions,
  ): Promise<AiProviderResult> {
    const client = new GoogleGenAI({
      apiKey: config.apiKey,
      apiVersion: GEMINI_API_VERSION,
      httpOptions: { timeout: options.timeoutMs ?? 30 * 60 * 1000 },
    });

    const systemParts = messages.filter((m) => m.role === 'system');
    const systemInstruction =
      systemParts.map((m) => m.content).join('\n\n') || undefined;

    // Gemini uses 'user' and 'model' roles (not 'assistant')
    const contents = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));

    try {
      const response = await client.models.generateContent({
        model: config.model,
        contents,
        config: {
          temperature: options.temperature ?? 0.3,
          ...(options.maxTokens !== undefined
            ? { maxOutputTokens: options.maxTokens }
            : {}),
          ...(systemInstruction !== undefined ? { systemInstruction } : {}),
        },
      });

      const meta = response.usageMetadata;
      return {
        text: response.text ?? '',
        usage: meta
          ? {
              inputTokens: meta.promptTokenCount ?? 0,
              // Include thinking tokens — they are billed as output.
              outputTokens:
                (meta.candidatesTokenCount ?? 0) +
                (meta.thoughtsTokenCount ?? 0),
            }
          : null,
      };
    } catch (err) {
      throw mapGeminiError(err);
    }
  }

  async completeWithTools(
    messages: AiToolMessage[],
    tools: AiToolDefinition[],
    config: AiProviderRuntimeConfig,
    options: AiCompletionOptions,
  ): Promise<AiToolProviderResult> {
    const client = new GoogleGenAI({
      apiKey: config.apiKey,
      apiVersion: GEMINI_API_VERSION,
      httpOptions: { timeout: options.timeoutMs ?? 30 * 60 * 1000 },
    });

    const systemInstruction =
      messages
        .filter((m) => m.role === 'system')
        .map((m) => m.content)
        .join('\n\n') || undefined;

    const contents: Array<{
      role: string;
      parts: Array<Record<string, unknown>>;
    }> = [];
    for (const m of messages) {
      if (m.role === 'system') continue;
      if (m.role === 'tool') {
        let responseObj: Record<string, unknown>;
        try {
          const parsed = JSON.parse(m.content);
          responseObj =
            parsed && typeof parsed === 'object' && !Array.isArray(parsed)
              ? (parsed as Record<string, unknown>)
              : { result: parsed };
        } catch {
          responseObj = { result: m.content };
        }
        contents.push({
          role: 'user',
          parts: [
            {
              functionResponse: {
                name: m.name,
                response: responseObj,
              },
            },
          ],
        });
        continue;
      }
      if (m.role === 'assistant' && m.toolCalls?.length) {
        const parts: Array<Record<string, unknown>> = [];
        if (m.content) parts.push({ text: m.content });
        for (const tc of m.toolCalls) {
          parts.push({
            functionCall: { name: tc.name, args: tc.arguments ?? {} },
          });
        }
        contents.push({ role: 'model', parts });
        continue;
      }
      contents.push({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      });
    }

    try {
      const response = await client.models.generateContent({
        model: config.model,
        contents,
        config: {
          temperature: options.temperature ?? 0.2,
          ...(options.maxTokens !== undefined
            ? { maxOutputTokens: options.maxTokens }
            : {}),
          ...(systemInstruction !== undefined ? { systemInstruction } : {}),
          ...(tools.length > 0
            ? {
                tools: [
                  {
                    functionDeclarations: tools.map((t) => ({
                      name: t.name,
                      description: t.description,
                      parametersJsonSchema: t.parameters,
                    })),
                  },
                ] as never,
              }
            : {}),
        },
      });

      const toolCalls: AiToolCall[] = (response.functionCalls ?? []).map(
        (fc, idx) => ({
          id: fc.id ?? `call_${Date.now()}_${idx}`,
          name: fc.name ?? '',
          arguments:
            fc.args && typeof fc.args === 'object' && !Array.isArray(fc.args)
              ? fc.args
              : {},
        }),
      );

      const meta = response.usageMetadata;
      return {
        text: response.text ?? '',
        toolCalls,
        usage: meta
          ? {
              inputTokens: meta.promptTokenCount ?? 0,
              outputTokens:
                (meta.candidatesTokenCount ?? 0) +
                (meta.thoughtsTokenCount ?? 0),
            }
          : null,
      };
    } catch (err) {
      throw mapGeminiError(err);
    }
  }
}

/**
 * HTTP status of a Gemini SDK failure, when it carries one. `ApiError`
 * exposes it as `status`; other shapes surface it as `statusCode` or `code`,
 * or only inside the message ("... 400 ...", "status 429").
 */
function geminiStatus(err: Error): number | undefined {
  const record = err as Error & {
    status?: unknown;
    statusCode?: unknown;
    code?: unknown;
  };
  for (const field of [record.status, record.statusCode, record.code]) {
    if (typeof field === 'number' && Number.isFinite(field)) return field;
  }
  const match = err.message.match(/\b([1-5]\d\d)\b/);
  return match ? Number(match[1]) : undefined;
}

function mapGeminiError(err: unknown): Error {
  if (!(err instanceof Error)) {
    return new AiProviderError(String(err));
  }

  const msg = err.message.toLowerCase();
  const status = geminiStatus(err);

  if (
    msg.includes('api key not valid') ||
    msg.includes('api_key_invalid') ||
    msg.includes('unauthorized') ||
    msg.includes('invalid api key') ||
    msg.includes('permission denied')
  ) {
    return new AiAuthError(
      `Gemini authentication failed. Check the API key in AI provider settings. (${err.message})`,
    );
  }
  // HTTP 402 is "payment required": the allowance is gone, never a blip.
  if (status === 402) {
    return new AiQuotaExhaustedError(
      `Gemini quota exhausted. (${err.message})`,
    );
  }
  if (
    status === 429 ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota') ||
    msg.includes('rate limit')
  ) {
    return new AiRateLimitError(
      `Gemini rate limit reached. Retry later. (${err.message})`,
    );
  }
  if (
    msg.includes('not found') ||
    (msg.includes('model') && msg.includes('404'))
  ) {
    return new AiModelNotFoundError(`Gemini model not found. (${err.message})`);
  }

  // An unknown 4xx (e.g. a safety-block 400) is a final answer for this
  // input, not a busy provider: it carries its status so the client does not
  // retry it. Retry stays for 5xx, plain 429s and network errors (no status).
  if (status !== undefined && status >= 400 && status < 500) {
    return new AiProviderError(err.message, status);
  }
  return new AiProviderError(
    err.message,
    status !== undefined && status >= 500 ? status : undefined,
  );
}
