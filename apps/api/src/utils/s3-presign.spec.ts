import { presignedGetUrl } from './s3-presign';

describe('presignedGetUrl', () => {
  it('signs the example of the AWS documentation as AWS does', () => {
    // "Authenticating Requests: Using Query Parameters (AWS Signature Version 4)".
    const url = presignedGetUrl({
      region: 'us-east-1',
      bucket: 'examplebucket',
      key: 'test.txt',
      forcePathStyle: false,
      credentials: {
        accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
        secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      },
      expiresSeconds: 86400,
      now: new Date('2013-05-24T00:00:00.000Z'),
    });
    expect(url).toContain('https://examplebucket.s3.amazonaws.com/test.txt?');
    expect(url).toContain(
      'X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404',
    );
  });

  it('puts the bucket in the path for S3-compatible stores', () => {
    const url = presignedGetUrl({
      endpoint: 'http://s3.local:9000',
      region: 'eu-west-1',
      bucket: 'data',
      key: 'workflows/a b/x.parquet',
      forcePathStyle: true,
      credentials: { accessKeyId: 'k', secretAccessKey: 's' },
      expiresSeconds: 60,
    });
    expect(url).toMatch(
      /^http:\/\/s3\.local:9000\/data\/workflows\/a%20b\/x\.parquet\?X-Amz-Algorithm=/,
    );
  });
});
