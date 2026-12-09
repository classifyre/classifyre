import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WEBHOOK_RESPONSE_BODY_BYTES } from './webhook-config';
import { WebhookHttpClient } from './webhook-http';

/**
 * The webhook HTTP client against a real server on loopback: what it sends,
 * what it keeps of the answer, and what the target policy refuses. Loopback
 * is a private address, so sending needs `private-allowed`.
 */
describe('WebhookHttpClient', () => {
  let server: Server;
  let base: string;
  let received: {
    method?: string;
    headers: Record<string, unknown>;
    body: string;
  }[];
  let answer: (res: import('node:http').ServerResponse) => void;
  const client = new WebhookHttpClient();

  beforeAll(async () => {
    server = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        received.push({ method: req.method, headers: req.headers, body });
        answer(res);
      });
    });
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await client.onModuleDestroy();
    await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(() => {
    received = [];
  });

  const post = (url: string, policy: 'public-only' | 'private-allowed') =>
    client.post({
      url,
      headers: { 'content-type': 'application/json', 'webhook-id': 'msg_1' },
      body: '{"type":"scan.completed"}',
      policy,
    });

  it('POSTs the body with its headers and keeps the answer', async () => {
    answer = (res) => {
      res.setHeader('x-request-id', 'abc');
      res.setHeader('set-cookie', 'session=secret');
      res.writeHead(202).end('accepted');
    };
    const result = await post(`${base}/hook`, 'private-allowed');
    expect(result).toMatchObject({
      status: 202,
      body: 'accepted',
      error: null,
      blocked: false,
    });
    expect(result.headers['x-request-id']).toBe('abc');
    // Cookies are never kept in the delivery log.
    expect(result.headers['set-cookie']).toBeUndefined();
    expect(received[0]).toMatchObject({
      method: 'POST',
      body: '{"type":"scan.completed"}',
    });
    expect(received[0].headers['webhook-id']).toBe('msg_1');
  });

  it('keeps only the start of a long answer', async () => {
    answer = (res) =>
      res.writeHead(500).end('x'.repeat(WEBHOOK_RESPONSE_BODY_BYTES * 3));
    const result = await post(`${base}/hook`, 'private-allowed');
    expect(result.status).toBe(500);
    expect(result.body).toHaveLength(WEBHOOK_RESPONSE_BODY_BYTES);
  });

  it('records a redirect as the answer and does not follow it', async () => {
    answer = (res) =>
      res.writeHead(302, { location: `${base}/elsewhere` }).end();
    const result = await post(`${base}/hook`, 'private-allowed');
    expect(result.status).toBe(302);
    expect(received).toHaveLength(1);
  });

  it('refuses a private address under public-only, without connecting', async () => {
    answer = (res) => res.writeHead(200).end();
    const result = await post(`${base}/hook`, 'public-only');
    expect(result.status).toBeNull();
    expect(result.blocked).toBe(true);
    expect(result.error).toMatch(/private or local/);
    expect(received).toHaveLength(0);
  });

  it('refuses a local name under public-only', async () => {
    const port = (server.address() as AddressInfo).port;
    const result = await post(`http://localhost:${port}/hook`, 'public-only');
    expect(result.blocked).toBe(true);
    expect(received).toHaveLength(0);
  });

  it('reports a refused connection as an error to retry', async () => {
    const closed = createServer();
    await new Promise<void>((resolve) =>
      closed.listen(0, '127.0.0.1', resolve),
    );
    const port = (closed.address() as AddressInfo).port;
    await new Promise((resolve) => closed.close(resolve));
    const result = await post(`http://127.0.0.1:${port}/`, 'private-allowed');
    expect(result.status).toBeNull();
    expect(result.blocked).toBe(false);
    expect(result.error).toBeTruthy();
  });
});
