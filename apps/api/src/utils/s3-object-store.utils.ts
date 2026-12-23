import {
  CreateBucketCommand,
  HeadBucketCommand,
  NoSuchKey,
  S3Client,
} from '@aws-sdk/client-s3';
import type { Logger } from '@nestjs/common';

export interface S3ClientEnvConfig {
  client: S3Client;
  endpoint?: string;
  region: string;
  forcePathStyle: boolean;
}

/**
 * Creates an S3Client from the standard `S3_*` environment variables shared by
 * runner log persistence and uploaded source file storage.
 */
export function createS3ClientFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): S3ClientEnvConfig {
  const endpoint = env.S3_ENDPOINT?.trim() || undefined;
  const region = env.S3_REGION?.trim() || 'us-east-1';
  const forcePathStyle = env.S3_FORCE_PATH_STYLE !== 'false';

  const client = new S3Client({
    region,
    ...(endpoint ? { endpoint } : {}),
    forcePathStyle,
    credentials:
      env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
        ? {
            accessKeyId: env.S3_ACCESS_KEY_ID,
            secretAccessKey: env.S3_SECRET_ACCESS_KEY,
          }
        : undefined,
  });

  return { client, endpoint, region, forcePathStyle };
}

export function isNotFoundS3Error(err: unknown): boolean {
  const e = err as {
    name?: string;
    Code?: string;
    $metadata?: { httpStatusCode?: number };
  };
  return (
    err instanceof NoSuchKey ||
    e?.name === 'NoSuchKey' ||
    e?.Code === 'NoSuchKey' ||
    e?.$metadata?.httpStatusCode === 404
  );
}

export async function ensureS3Bucket(
  client: S3Client,
  bucket: string,
  logger: Logger,
  options?: { label?: string; throwOnError?: boolean },
): Promise<void> {
  const throwOnError = options?.throwOnError ?? true;
  try {
    await client.send(new HeadBucketCommand({ Bucket: bucket }));
  } catch {
    try {
      await client.send(new CreateBucketCommand({ Bucket: bucket }));
      const suffix = options?.label ? ` for ${options.label}` : '';
      logger.log(`Created S3 bucket${suffix}: ${bucket}`);
    } catch (err: unknown) {
      const e = err as { Code?: string; name?: string; message?: string };
      if (
        e?.Code === 'BucketAlreadyOwnedByYou' ||
        e?.name === 'BucketAlreadyOwnedByYou'
      ) {
        return;
      }
      if (throwOnError) {
        throw err;
      }
      logger.error(
        `Failed to create S3 bucket ${bucket}: ${e?.message ?? String(err)}`,
      );
    }
  }
}
