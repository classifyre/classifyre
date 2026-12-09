import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Agent, request } from 'undici';
import {
  assertTargetUrl,
  BlockedTargetError,
  guardedLookup,
  type TargetPolicy,
} from '../../utils/network-guard';
import {
  WEBHOOK_RESPONSE_BODY_BYTES,
  WEBHOOK_TIMEOUT_MS,
} from './webhook-config';

export interface WebhookHttpResult {
  /** Null when no response came (timeout, refused, blocked). */
  status: number | null;
  headers: Record<string, string>;
  /** The first bytes of the response body. */
  body: string | null;
  durationMs: number;
  error: string | null;
  /** The target is not allowed: retrying will not help. */
  blocked: boolean;
}

/** Response headers kept in the delivery log; never cookies. */
const MAX_HEADERS = 30;
const MAX_HEADER_VALUE = 500;

function keptHeaders(
  raw: Record<string, string | string[] | undefined>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(raw)) {
    if (Object.keys(out).length >= MAX_HEADERS) break;
    const key = name.toLowerCase();
    if (key === 'set-cookie' || value === undefined) continue;
    out[key] = (Array.isArray(value) ? value.join(', ') : value).slice(
      0,
      MAX_HEADER_VALUE,
    );
  }
  return out;
}

/**
 * Sends webhook requests: POST, a short timeout, no redirects (a redirect is
 * an answer, recorded as such), and connections only to addresses the target
 * policy allows, checked when the socket connects (DNS rebinding) as well as
 * before (an address written into the URL).
 */
@Injectable()
export class WebhookHttpClient implements OnModuleDestroy {
  private readonly agents = new Map<TargetPolicy, Agent>();

  async onModuleDestroy(): Promise<void> {
    await Promise.all([...this.agents.values()].map((agent) => agent.close()));
    this.agents.clear();
  }

  private agent(policy: TargetPolicy): Agent {
    let agent = this.agents.get(policy);
    if (!agent) {
      agent = new Agent({
        connect: { lookup: guardedLookup(policy), timeout: 5_000 },
        keepAliveTimeout: 10_000,
        connections: 4,
      });
      this.agents.set(policy, agent);
    }
    return agent;
  }

  async post(input: {
    url: string;
    headers: Record<string, string>;
    body: string;
    policy: TargetPolicy;
  }): Promise<WebhookHttpResult> {
    const started = Date.now();
    const result = (
      partial: Partial<WebhookHttpResult>,
    ): WebhookHttpResult => ({
      status: null,
      headers: {},
      body: null,
      error: null,
      blocked: false,
      ...partial,
      durationMs: Date.now() - started,
    });
    try {
      assertTargetUrl(input.url, input.policy, 'The webhook URL');
    } catch (error) {
      return result({ error: (error as Error).message, blocked: true });
    }
    try {
      const response = await request(input.url, {
        method: 'POST',
        headers: input.headers,
        body: input.body,
        dispatcher: this.agent(input.policy),
        headersTimeout: WEBHOOK_TIMEOUT_MS,
        bodyTimeout: WEBHOOK_TIMEOUT_MS,
        signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
      });
      const body = await readStart(response.body, WEBHOOK_RESPONSE_BODY_BYTES);
      return result({
        status: response.statusCode,
        headers: keptHeaders(response.headers),
        body,
      });
    } catch (error) {
      const blocked =
        error instanceof BlockedTargetError ||
        (error as { code?: string }).code === 'EBLOCKEDTARGET' ||
        (error as { cause?: { code?: string } }).cause?.code ===
          'EBLOCKEDTARGET';
      return result({ error: describe(error), blocked });
    }
  }
}

/** The first `limit` bytes of a body as text; the rest is not read. */
async function readStart(
  body: AsyncIterable<Buffer | Uint8Array> & { destroy?: () => void },
  limit: number,
): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for await (const chunk of body) {
      const buffer = Buffer.from(chunk);
      chunks.push(buffer.subarray(0, Math.max(0, limit - size)));
      size += buffer.length;
      if (size >= limit) break;
    }
  } finally {
    if (size >= limit) body.destroy?.();
  }
  return Buffer.concat(chunks).toString('utf8');
}

function describe(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const cause = (error as { cause?: unknown }).cause;
  const name = error.name === 'Error' ? '' : `${error.name}: `;
  const detail =
    cause instanceof Error && cause.message && cause.message !== error.message
      ? ` (${cause.message})`
      : '';
  return `${name}${error.message}${detail}`.slice(0, 500);
}
