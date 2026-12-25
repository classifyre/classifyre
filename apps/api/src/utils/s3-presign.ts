import { createHash, createHmac } from 'crypto';

export interface PresignInput {
  endpoint?: string;
  region: string;
  bucket: string;
  key: string;
  forcePathStyle: boolean;
  credentials: {
    accessKeyId: string;
    secretAccessKey: string;
    sessionToken?: string;
  };
  expiresSeconds: number;
  now?: Date;
}

/**
 * A link that reads one S3 object for a while, with nothing but the link
 * (AWS Signature Version 4, query string form). For CLI jobs, which are given
 * the one file they need and never the platform's storage key.
 */
export function presignedGetUrl(input: PresignInput): string {
  return presign('GET', input, {});
}

/**
 * A link that writes one S3 object of exactly this size for a while. Whoever
 * holds it can write again until it expires, so nothing that was checked may
 * stay under its key (workflows/workflow-result.store.ts).
 */
export function presignedPutUrl(
  input: PresignInput & { contentLength: number },
): string {
  return presign('PUT', input, {
    'content-length': String(input.contentLength),
  });
}

function presign(
  method: 'GET' | 'PUT',
  input: PresignInput,
  /** Lower-case names of headers the request has to carry as signed. */
  extraHeaders: Record<string, string>,
): string {
  const { region, bucket, credentials } = input;
  const base = new URL(
    input.endpoint ??
      (region === 'us-east-1'
        ? 'https://s3.amazonaws.com'
        : `https://s3.${region}.amazonaws.com`),
  );
  const host = input.forcePathStyle ? base.host : `${bucket}.${base.host}`;
  const path = [
    base.pathname.replace(/\/+$/, ''),
    ...(input.forcePathStyle ? [encode(bucket)] : []),
    ...input.key.split('/').map(encode),
  ].join('/');
  const canonicalPath = path.startsWith('/') ? path : `/${path}`;

  const stamp = (input.now ?? new Date())
    .toISOString()
    .replace(/[-:]|\.\d{3}/g, '');
  const day = stamp.slice(0, 8);
  const scope = `${day}/${region}/s3/aws4_request`;
  const headers = Object.entries({ ...extraHeaders, host }).sort(([a], [b]) =>
    a < b ? -1 : 1,
  );
  const signedHeaders = headers.map(([name]) => name).join(';');
  const query = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${credentials.accessKeyId}/${scope}`],
    ['X-Amz-Date', stamp],
    ['X-Amz-Expires', String(Math.trunc(input.expiresSeconds))],
    ...(credentials.sessionToken
      ? [['X-Amz-Security-Token', credentials.sessionToken]]
      : []),
    ['X-Amz-SignedHeaders', signedHeaders],
  ]
    .map(([name, value]) => `${encode(name)}=${encode(value)}`)
    .join('&');
  const request = [
    method,
    canonicalPath,
    query,
    ...headers.map(([name, value]) => `${name}:${value}`),
    '',
    signedHeaders,
    'UNSIGNED-PAYLOAD',
  ].join('\n');
  const toSign = [
    'AWS4-HMAC-SHA256',
    stamp,
    scope,
    createHash('sha256').update(request, 'utf8').digest('hex'),
  ].join('\n');
  const signingKey = [day, region, 's3', 'aws4_request'].reduce<Buffer>(
    (key, part) => createHmac('sha256', key).update(part, 'utf8').digest(),
    Buffer.from(`AWS4${credentials.secretAccessKey}`, 'utf8'),
  );
  const signature = createHmac('sha256', signingKey)
    .update(toSign, 'utf8')
    .digest('hex');
  return `${base.protocol}//${host}${canonicalPath}?${query}&X-Amz-Signature=${signature}`;
}

/** RFC 3986: what `encodeURIComponent` leaves alone, S3 wants encoded. */
function encode(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}
