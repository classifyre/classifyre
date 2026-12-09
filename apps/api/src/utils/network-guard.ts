import { lookup as dnsLookup } from 'node:dns';
import { lookup as dnsLookupAsync } from 'node:dns/promises';
import { isIP, type LookupFunction } from 'node:net';
import ipaddr from 'ipaddr.js';

/**
 * Where the server may send requests that someone else chose the address of
 * (a webhook URL, a detector sample URL): the guard against SSRF, a request
 * made to point the server at its own network.
 *
 * - `public`: ordinary internet addresses.
 * - `private`: the operator's own network (RFC 1918, loopback, unique-local,
 *   carrier-grade NAT). Allowed only where the operator says so.
 * - `blocked`: never, whatever the policy: link-local (cloud metadata lives at
 *   169.254.169.254), unspecified, multicast, broadcast, reserved and
 *   documentation ranges, and the known metadata addresses outside them.
 */
export type AddressClass = 'public' | 'private' | 'blocked';

/** Who a guarded request may reach. */
export type TargetPolicy = 'public-only' | 'private-allowed';

const PRIVATE_RANGES = new Set([
  'private',
  'loopback',
  'uniqueLocal',
  'carrierGradeNat',
]);

/** Metadata services outside link-local: AWS IPv6, Alibaba Cloud. */
const METADATA_ADDRESSES = new Set(['fd00:ec2::254', '100.100.100.200']);

export function classifyAddress(address: string): AddressClass {
  if (!ipaddr.isValid(address)) return 'blocked';
  let parsed = ipaddr.parse(address);
  if (parsed.kind() === 'ipv6') {
    const v6 = parsed as ipaddr.IPv6;
    if (v6.isIPv4MappedAddress()) parsed = v6.toIPv4Address();
  }
  if (METADATA_ADDRESSES.has(parsed.toNormalizedString())) return 'blocked';
  if (METADATA_ADDRESSES.has(parsed.toString())) return 'blocked';
  const range = parsed.range();
  if (range === 'unicast') return 'public';
  if (PRIVATE_RANGES.has(range)) return 'private';
  return 'blocked';
}

/** Anything but an ordinary public address. */
export function isPrivateAddress(address: string): boolean {
  return classifyAddress(address) !== 'public';
}

export function addressAllowed(address: string, policy: TargetPolicy): boolean {
  const kind = classifyAddress(address);
  return (
    kind === 'public' || (kind === 'private' && policy === 'private-allowed')
  );
}

export class BlockedTargetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BlockedTargetError';
  }
}

/**
 * The URL itself, before any lookup: scheme (http or https under either
 * policy: a plain-http target inside a network is common, and its address is
 * what the policy guards), credentials, and a host that is an address or
 * `localhost`.
 */
export function assertTargetUrl(
  rawUrl: string,
  policy: TargetPolicy,
  label = 'URL',
): URL {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new BlockedTargetError(`${label} is not a valid URL.`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new BlockedTargetError(`${label} must use http or https.`);
  }
  if (url.username || url.password) {
    throw new BlockedTargetError(`${label} must not contain credentials.`);
  }
  // `localhost.` is `localhost`: a fully qualified name ends in a dot.
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (isIP(host) && !addressAllowed(host, policy)) {
    throw new BlockedTargetError(
      `${label} points at a private or local address.`,
    );
  }
  if (
    policy === 'public-only' &&
    (host === 'localhost' || host.endsWith('.localhost'))
  ) {
    throw new BlockedTargetError(`${label} points at a local address.`);
  }
  return url;
}

/** Lookup errors that mean "this name has no address here", not a failure. */
const UNRESOLVED_CODES = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ENODATA']);

/**
 * Resolves the URL's host and refuses it when any address it resolves to is
 * not allowed. A check before the request, not instead of
 * {@link guardedLookup}: DNS may answer differently a moment later.
 *
 * A name that does not resolve here is accepted: it may exist only where the
 * request is sent from (a name inside another network, a record not yet
 * created), and every request still resolves it through
 * {@link guardedLookup}, which refuses what the policy refuses.
 */
export async function assertResolvesAllowed(
  rawUrl: string,
  policy: TargetPolicy,
  label = 'URL',
): Promise<void> {
  const url = assertTargetUrl(rawUrl, policy, label);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host)) return;
  let addresses: { address: string }[];
  try {
    addresses = await dnsLookupAsync(host, { all: true });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code && UNRESOLVED_CODES.has(code)) return;
    throw error;
  }
  if (addresses.some((entry) => !addressAllowed(entry.address, policy))) {
    throw new BlockedTargetError(
      `${label} resolves to a private or local address.`,
    );
  }
}

/**
 * A `lookup` for a socket's connect options that refuses disallowed addresses
 * at connect time, so a name that resolves to a public address when checked
 * and to a private one when used (DNS rebinding) still never connects.
 */
export function guardedLookup(policy: TargetPolicy): LookupFunction {
  return (hostname, options, callback) => {
    const wantsAll = options?.all === true;
    dnsLookup(hostname, { all: true }, (error, addresses) => {
      if (error) {
        callback(error, wantsAll ? [] : '', undefined);
        return;
      }
      const blocked = addresses.find(
        (entry) => !addressAllowed(entry.address, policy),
      );
      if (!addresses.length || blocked) {
        const refused = new BlockedTargetError(
          `${hostname} resolves to a private or local address (${blocked?.address ?? 'none'}).`,
        ) as NodeJS.ErrnoException;
        refused.code = 'EBLOCKEDTARGET';
        callback(refused, wantsAll ? [] : '', undefined);
        return;
      }
      if (wantsAll) {
        callback(null, addresses);
        return;
      }
      callback(null, addresses[0].address, addresses[0].family);
    });
  };
}
