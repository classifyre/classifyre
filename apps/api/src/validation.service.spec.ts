import { BadRequestException } from '@nestjs/common';
import { ValidationService } from './validation.service';

describe('ValidationService, Mounted Folder sources', () => {
  const service = new ValidationService();
  const folder = (path: string) => ({
    type: 'LOCAL_FOLDER',
    required: { path },
  });

  it('refuses a folder holding Classifyre’s own state when the source is saved', () => {
    // The all-in-one image's /var/lib/classifyre holds masked-config.key
    // (re-review 2026-11-22); the CLI refuses it again at every run.
    expect(() =>
      service.validate('LOCAL_FOLDER', folder('/var/lib/classifyre')),
    ).toThrow(BadRequestException);
    expect(() => service.validate('LOCAL_FOLDER', folder('/'))).toThrow(
      /cannot be a source/,
    );
  });

  it('does not collect every mistake of a request made of them', () => {
    const config = {
      required: Object.fromEntries(
        Array.from({ length: 100_000 }, (_, i) => [`k${i}`, 1]),
      ),
    };
    let message = '';
    try {
      service.validate('POSTGRESQL', config);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).not.toBe('');
    expect(message.length).toBeLessThan(20_000);
  });

  it('takes a folder mounted for data', () => {
    expect(() =>
      service.validate('LOCAL_FOLDER', folder('/data/case-files')),
    ).not.toThrow(/cannot be a source/);
  });
});

describe('ValidationService, Spark sources', () => {
  const service = new ValidationService();
  const spark = (over: Record<string, unknown> = {}) => ({
    type: 'SPARK_CONNECT',
    required: { address: 'spark.internal:443', spark_version: '4.1.3' },
    ...over,
  });
  const tls = (on: boolean) => ({ optional: { connection: { use_tls: on } } });
  const token = { masked: { token: 'secret' } };

  it('refuses a token that would travel in clear', () => {
    expect(() =>
      service.validate('SPARK_CONNECT', spark({ ...token, ...tls(false) })),
    ).toThrow(/token needs TLS/);
  });

  it('refuses the address of a metadata service', () => {
    expect(() =>
      service.validate(
        'SPARK_CONNECT',
        spark({
          required: { address: '169.254.169.254:80', spark_version: '4.1.3' },
        }),
      ),
    ).toThrow(/cannot be the address/);
  });

  it.each([
    ['a token with TLS', { ...token, ...tls(true) }],
    ['TLS left alone', token],
    ['a cluster inside without a sign-in', tls(false)],
    [
      'a private address',
      { required: { address: '10.0.0.7:15002', spark_version: '4.1.3' } },
    ],
  ])('takes %s', (_what, over) => {
    expect(() => service.validate('SPARK_CONNECT', spark(over))).not.toThrow();
  });
});
