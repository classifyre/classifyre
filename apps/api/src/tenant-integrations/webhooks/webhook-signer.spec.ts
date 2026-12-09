import { Webhook } from 'standardwebhooks';
import {
  newSigningSecret,
  secretPreview,
  signDelivery,
} from './webhook-signer';

describe('webhook signing', () => {
  const body = JSON.stringify({ id: 'evt_1', type: 'scan.failed', data: {} });

  it('makes whsec_ secrets', () => {
    const secret = newSigningSecret();
    expect(secret).toMatch(/^whsec_[A-Za-z0-9+/]+=*$/);
    expect(Buffer.from(secret.slice(6), 'base64')).toHaveLength(32);
    expect(secretPreview(secret)).toBe(`whsec_…${secret.slice(-4)}`);
  });

  it('signs so the Standard Webhooks library verifies it', () => {
    const secret = newSigningSecret();
    const headers = signDelivery({
      messageId: 'evt_1',
      body,
      secrets: [secret],
    });
    expect(headers['webhook-id']).toBe('evt_1');
    expect(new Webhook(secret).verify(body, { ...headers })).toEqual(
      JSON.parse(body),
    );
  });

  it('fails verification for a changed body or another secret', () => {
    const secret = newSigningSecret();
    const headers = signDelivery({
      messageId: 'evt_1',
      body,
      secrets: [secret],
    });
    expect(() =>
      new Webhook(secret).verify(body.replace('failed', 'passed'), {
        ...headers,
      }),
    ).toThrow();
    expect(() =>
      new Webhook(newSigningSecret()).verify(body, { ...headers }),
    ).toThrow();
  });

  it('signs with both secrets during a rotation', () => {
    const current = newSigningSecret();
    const previous = newSigningSecret();
    const headers = signDelivery({
      messageId: 'evt_1',
      body,
      secrets: [current, previous],
    });
    expect(headers['webhook-signature'].split(' ')).toHaveLength(2);
    expect(() =>
      new Webhook(current).verify(body, { ...headers }),
    ).not.toThrow();
    expect(() =>
      new Webhook(previous).verify(body, { ...headers }),
    ).not.toThrow();
  });

  it('is refused when the timestamp is too old (replay)', () => {
    const secret = newSigningSecret();
    const headers = signDelivery({
      messageId: 'evt_1',
      body,
      secrets: [secret],
      at: new Date(Date.now() - 10 * 60_000),
    });
    expect(() => new Webhook(secret).verify(body, { ...headers })).toThrow();
  });
});
