export type AiRole = 'system' | 'user' | 'assistant';

export interface AiMessage {
  role: AiRole;
  content: string;
}

/** A plain JSON Schema object used to describe a structured output shape. */
export type JsonSchema = Record<string, unknown>;

export interface AiCompletionOptions {
  /** Sampling temperature (0–1). Default: 0.3. Claude does not accept one. */
  temperature?: number;
  /** Max tokens to generate. Provider default when omitted. */
  maxTokens?: number;
  /**
   * Max retry attempts when completeJson fails to produce valid JSON.
   * Default: 2 (3 total attempts).
   */
  maxRetries?: number;
  /**
   * Target a specific AI provider credential by id. When omitted, the
   * provider selected for the interactive Assistant is used.
   */
  configId?: string;
  /**
   * JSON Schema the response must match. Providers that support native
   * structured output (OpenAI-compatible response_format) enforce it
   * server-side; others fall back to the prompt hint + validation loop.
   */
  jsonSchema?: JsonSchema;
  /**
   * Optional repair hook run after JSON extraction and before validation —
   * fixes known model shape quirks (e.g. singular keys, nested arrays).
   */
  repair?: (value: unknown) => unknown;
  /**
   * Retries on provider rate limiting / connection blips, with increasing
   * delays. Default: 3 (delays 60s/120s/240s). Set 0 to fail fast.
   */
  rateLimitRetries?: number;
  /**
   * How long one request may take before it is given up. Default: 30 minutes,
   * for background work; set it where a person is waiting.
   */
  timeoutMs?: number;
}

/** Token consumption reported by the provider for one or more requests. */
export interface AiUsage {
  inputTokens: number;
  outputTokens: number;
  /**
   * Subset of inputTokens served from the provider's prompt cache (currently
   * only populated for OPENAI_COMPATIBLE, via `usage.prompt_tokens_details.
   * cached_tokens`). Undefined/0 means the provider reported no cache usage
   * — not necessarily that nothing was cached.
   */
  cachedInputTokens?: number;
}

export interface AiResponse<T = string> {
  content: T;
  model: string;
  provider: AiProviderType;
  /** Raw provider output the content was parsed from (set by completeJson). */
  raw?: string;
  /**
   * Total token consumption across every provider request made to produce
   * this response (including failed JSON attempts that were retried).
   * Null when the provider did not report usage.
   */
  usage: AiUsage | null;
}

export type AiProviderType = 'OPENAI_COMPATIBLE' | 'CLAUDE' | 'GEMINI';

/**
 * What a client library is given when the endpoint takes no key. The OpenAI
 * SDK and LiteLLM both refuse an empty key before sending anything.
 */
export const KEYLESS_API_KEY = 'not-needed';

/** Runtime config derived from DB + decrypted key. */
export interface AiProviderRuntimeConfig {
  provider: AiProviderType;
  model: string;
  /**
   * Empty for an OpenAI-compatible endpoint that takes no key (a self-hosted
   * server). Clients that insist on a non-empty key are handed
   * {@link KEYLESS_API_KEY} instead; such servers ignore the header.
   */
  apiKey: string;
  baseUrl?: string | null;
  contextSize?: number | null;
  supportsVision: boolean;
  supportsEmbedding?: boolean;
  /** Shape of the embedding model, when this provider serves one. */
  embeddingDimensions?: number | null;
  embeddingPooling?: string | null;
  /** Task prompts of the embedding model: what is stored, and what is asked. */
  embeddingDocumentPrefix?: string | null;
  embeddingQueryPrefix?: string | null;
  /** What the embedding model takes besides text, and how it is sent. */
  embeddingModalities?: string[];
  embeddingMediaFormat?: string | null;
}

/** One provider request's result: the raw text plus reported token usage. */
export interface AiProviderResult {
  text: string;
  /** Null when the provider response carried no usage metadata. */
  usage: AiUsage | null;
}

/** A callable tool exposed to the model in a native tool-calling turn. */
export interface AiToolDefinition {
  name: string;
  description: string;
  parameters: JsonSchema;
}

/** One tool invocation emitted by the model. */
export interface AiToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

/** Conversation message for multi-turn native tool-calling sessions. */
export type AiToolMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string; toolCalls?: AiToolCall[] }
  | { role: 'tool'; toolCallId: string; name: string; content: string };

/** Provider result from a single native tool-calling turn. */
export interface AiToolProviderResult {
  text: string;
  toolCalls: AiToolCall[];
  usage: AiUsage | null;
}

/** Public response returned by AiClientService.completeWithTools(). */
export interface AiToolResponse {
  text: string;
  toolCalls: AiToolCall[];
  model: string;
  provider: AiProviderType;
  usage: AiUsage | null;
}

/** Internal interface every provider must implement. */
export interface IAiProvider {
  /**
   * Generate a text completion. Returns the raw string from the provider
   * plus its reported token usage. Throws typed AiError subclasses on failure.
   */
  complete(
    messages: AiMessage[],
    config: AiProviderRuntimeConfig,
    options: AiCompletionOptions,
  ): Promise<AiProviderResult>;

  /**
   * Generate one turn with native tool calling. Returns assistant text,
   * zero or more tool calls, and reported token usage.
   */
  completeWithTools(
    messages: AiToolMessage[],
    tools: AiToolDefinition[],
    config: AiProviderRuntimeConfig,
    options: AiCompletionOptions,
  ): Promise<AiToolProviderResult>;
}
