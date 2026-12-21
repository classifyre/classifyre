import OpenAI, { APIError } from 'openai';
import {
  AiProviderError,
  AiQuotaExhaustedError,
  AiRateLimitError,
} from '../errors';
import type { AiProviderRuntimeConfig } from '../types';
import { OpenAiProvider } from './openai.provider';

// bun test's jest shim has no requireActual, so the mock re-declares the
// SDK's error hierarchy instead of re-exporting it. instanceof still works
// because the provider and this spec resolve the same mocked classes.
jest.mock('openai', () => {
  class APIError extends Error {
    readonly status: number;
    readonly error: unknown;
    readonly headers: unknown;
    constructor(
      status: number,
      error: unknown,
      message: string | undefined,
      headers: unknown,
    ) {
      super(message);
      this.name = 'APIError';
      this.status = status;
      this.error = error;
      this.headers = headers;
    }
  }
  class AuthenticationError extends APIError {}
  class NotFoundError extends APIError {}
  class RateLimitError extends APIError {}
  class APIConnectionError extends Error {}
  const MockClient = jest.fn();
  (MockClient as unknown as Record<string, unknown>).APIError = APIError;
  return {
    __esModule: true,
    default: MockClient,
    APIError,
    AuthenticationError,
    NotFoundError,
    RateLimitError,
    APIConnectionError,
  };
});

const MockOpenAI = OpenAI as unknown as jest.Mock;
const create = jest.fn();

const config: AiProviderRuntimeConfig = {
  provider: 'OPENAI_COMPATIBLE',
  model: 'test-model',
  apiKey: '[REDACTED]',
  baseUrl: null,
  supportsVision: false,
};

const messages = [{ role: 'user' as const, content: 'hi' }];

describe('OpenAiProvider error mapping', () => {
  beforeEach(() => {
    create.mockReset();
    MockOpenAI.mockImplementation(() => ({
      chat: { completions: { create } },
    }));
  });

  it('maps HTTP 402 to quota exhausted', async () => {
    create.mockRejectedValueOnce(
      new APIError(
        402,
        undefined,
        '402 Payment Required: add funds',
        undefined,
      ),
    );

    const attempt = new OpenAiProvider().complete(messages, config, {});

    await expect(attempt).rejects.toBeInstanceOf(AiQuotaExhaustedError);
    // Still a rate limit for every existing handler.
    await expect(attempt).rejects.toBeInstanceOf(AiRateLimitError);
  });

  it('maps a billing-exhaustion body to quota exhausted whatever the status', async () => {
    create.mockRejectedValueOnce(
      new APIError(
        400,
        undefined,
        '400 failed_precondition: insufficient_credit, balance empty',
        undefined,
      ),
    );

    await expect(
      new OpenAiProvider().complete(messages, config, {}),
    ).rejects.toBeInstanceOf(AiQuotaExhaustedError);
  });

  it('leaves an ordinary 400 as a plain provider error', async () => {
    create.mockRejectedValueOnce(
      new APIError(400, undefined, '400 bad request', undefined),
    );

    const attempt = new OpenAiProvider().complete(messages, config, {});

    await expect(attempt).rejects.toBeInstanceOf(AiProviderError);
    await expect(attempt).rejects.not.toBeInstanceOf(AiQuotaExhaustedError);
    await expect(attempt).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe('OpenAiProvider.completeWithTools', () => {
  beforeEach(() => {
    create.mockReset();
    MockOpenAI.mockImplementation(() => ({
      chat: { completions: { create } },
    }));
  });

  it('sends OpenAI function tools and parses tool_calls + usage', async () => {
    create.mockResolvedValueOnce({
      choices: [
        {
          message: {
            content: 'Checking request.',
            tool_calls: [
              {
                id: 'tc-1',
                type: 'function',
                function: {
                  name: 'get_access_request',
                  arguments: '{"id":"req-1"}',
                },
              },
              {
                id: 'tc-2',
                type: 'function',
                function: {
                  name: 'flag_for_human_review',
                  arguments: 'not-valid-json',
                },
              },
            ],
          },
        },
      ],
      usage: {
        prompt_tokens: 120,
        completion_tokens: 35,
        prompt_tokens_details: { cached_tokens: 40 },
      },
    });

    const result = await new OpenAiProvider().completeWithTools(
      [
        { role: 'system', content: 'You are an agent.' },
        { role: 'user', content: 'Inspect req-1' },
      ],
      [
        {
          name: 'get_access_request',
          description: 'Fetch access request',
          parameters: {
            type: 'object',
            properties: { id: { type: 'string' } },
          },
        },
      ],
      config,
      {},
    );

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'test-model',
        tool_choice: 'auto',
        tools: [
          expect.objectContaining({
            type: 'function',
            function: expect.objectContaining({ name: 'get_access_request' }),
          }),
        ],
      }),
    );
    expect(result.text).toBe('Checking request.');
    expect(result.toolCalls).toEqual([
      { id: 'tc-1', name: 'get_access_request', arguments: { id: 'req-1' } },
      { id: 'tc-2', name: 'flag_for_human_review', arguments: {} },
    ]);
    expect(result.usage).toEqual({
      inputTokens: 120,
      outputTokens: 35,
      cachedInputTokens: 40,
    });
  });
});
