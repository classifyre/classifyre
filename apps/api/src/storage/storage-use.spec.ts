import { AssetType } from '@prisma/client';
import { storageChangeProblem } from './storage-use';

const s3 = (connection?: Record<string, unknown>, masked = {}) => ({
  type: AssetType.S3_COMPATIBLE_STORAGE,
  config: {
    required: { bucket: 'b' },
    masked: {
      aws_access_key_id: 'enc:id',
      aws_secret_access_key: 'enc:s',
      ...masked,
    },
    ...(connection ? { optional: { connection } } : {}),
  },
});
const postgres = (required: Record<string, unknown>, password = 'enc:p') => ({
  type: AssetType.POSTGRESQL,
  config: { required, masked: { username: 'enc:u', password } },
});
const databricks = (workspace_url: string) => ({
  type: AssetType.DATABRICKS,
  config: {
    required: { workspace_url, warehouse_id: 'w' },
    masked: { token: 'enc:t' },
  },
});

const elsewhere = expect.stringContaining('same server');

describe('a change of a source something is kept in', () => {
  it('may write the same server in another way', () => {
    for (const [before, after] of [
      [s3(), s3({ region_name: 'us-east-1' })],
      [
        s3({ region_name: 'eu-west-1' }),
        s3({
          region_name: 'EU-WEST-1',
          endpoint_url: 'https://s3.eu-west-1.amazonaws.com/',
        }),
      ],
      [
        s3({ endpoint_url: 'https://s3.example.com' }),
        s3({ endpoint_url: 'https://S3.example.com/', region_name: 'auto' }),
      ],
      [postgres({ host: 'db' }), postgres({ host: 'DB ', port: 5432 }, 'new')],
      [
        databricks('https://a.cloud.databricks.com'),
        databricks('https://a.cloud.databricks.com/'),
      ],
    ]) {
      expect(storageChangeProblem(before, after)).toBeNull();
    }
  });

  it('may not lead to another server', () => {
    for (const [before, after] of [
      [s3(), s3({ region_name: 'eu-west-1' })],
      [s3(), s3({ endpoint_url: 'https://s3.example.com' })],
      [postgres({ host: 'db' }), postgres({ host: 'other' })],
      [postgres({ host: 'db' }), postgres({ host: 'db', port: 5433 })],
      [
        databricks('https://a.cloud.databricks.com'),
        databricks('https://b.cloud.databricks.com'),
      ],
      [postgres({ host: 'db' }), s3()],
    ]) {
      expect(storageChangeProblem(before, after)).toEqual(elsewhere);
    }
  });

  it('may not take away what keeping needs, unless it was gone before', () => {
    const temporary = s3(undefined, { aws_session_token: 'enc:t' });
    expect(storageChangeProblem(s3(), temporary)).toContain('temporary');
    expect(storageChangeProblem(temporary, temporary)).toBeNull();
    expect(storageChangeProblem(temporary, s3())).toBeNull();
  });

  it('is free for sources that never keep anything', () => {
    const mysql = (host: string) => ({
      type: AssetType.MYSQL,
      config: { required: { host } },
    });
    expect(storageChangeProblem(mysql('a'), mysql('b'))).toBeNull();
  });
});
