import { signDelivery } from '../webhook-signer';
import {
  EMPTY_CONFIG,
  statusOutcome,
  type WebhookDestination,
} from './destination';

/**
 * A custom endpoint: the v1 envelope as JSON, signed per Standard Webhooks
 * with the endpoint's `whsec_` secret. Its target is the endpoint's own URL,
 * checked by the service against the target policy.
 */
export const customDestination: WebhookDestination = {
  kind: 'custom',
  provider: 'custom',
  fields: [],
  signed: true,
  ownUrl: true,
  // Its only setting is the URL, checked by the service (an async lookup
  // against the target policy), so it has no fields of its own.
  parse: () => EMPTY_CONFIG,
  describe: () => '',
  prepare({ payload, endpointUrl, messageId, secrets, at, userAgent }) {
    const body = JSON.stringify(payload);
    const unsigned = {
      'content-type': 'application/json',
      'user-agent': userAgent,
    };
    const signed = signDelivery({ messageId, body, secrets, at });
    return {
      url: endpointUrl,
      headers: { ...unsigned, ...signed },
      body,
      logUrl: endpointUrl,
      logHeaders: {
        ...unsigned,
        'webhook-id': signed['webhook-id'],
        'webhook-timestamp': signed['webhook-timestamp'],
      },
    };
  },
  outcome: (result) => statusOutcome(result),
};
