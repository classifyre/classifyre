import { lookup } from 'node:dns';
import { lookup as lookupAsync } from 'node:dns/promises';
import {
  addressAllowed,
  assertResolvesAllowed,
  assertTargetUrl,
  classifyAddress,
  guardedLookup,
} from './network-guard';

jest.mock('node:dns', () => ({
  ...jest.requireActual('node:dns'),
  lookup: jest.fn(),
}));

jest.mock('node:dns/promises', () => ({
  ...jest.requireActual('node:dns/promises'),
  lookup: jest.fn(),
}));

const mockedLookup = lookup as unknown as jest.Mock;
const mockedLookupAsync = lookupAsync as unknown as jest.Mock;

describe('network guard', () => {
  it.each([
    ['8.8.8.8', 'public'],
    ['2606:4700:4700::1111', 'public'],
    ['10.0.0.5', 'private'],
    ['192.168.1.10', 'private'],
    ['127.0.0.1', 'private'],
    ['::1', 'private'],
    ['fd12:3456::1', 'private'],
    ['100.64.0.1', 'private'],
    ['169.254.169.254', 'blocked'],
    ['fe80::1', 'blocked'],
    ['fd00:ec2::254', 'blocked'],
    ['100.100.100.200', 'blocked'],
    ['0.0.0.0', 'blocked'],
    ['224.0.0.1', 'blocked'],
    ['192.0.2.10', 'blocked'],
    ['::ffff:169.254.169.254', 'blocked'],
    ['::ffff:10.0.0.1', 'private'],
    ['not-an-ip', 'blocked'],
  ])('%s is %s', (address, expected) => {
    expect(classifyAddress(address)).toBe(expected);
  });

  it('allows private addresses only where the operator says so', () => {
    expect(addressAllowed('10.0.0.5', 'public-only')).toBe(false);
    expect(addressAllowed('10.0.0.5', 'private-allowed')).toBe(true);
    expect(addressAllowed('169.254.169.254', 'private-allowed')).toBe(false);
  });

  describe('URLs', () => {
    it('takes http and https under either policy', () => {
      expect(
        assertTargetUrl('http://hooks.example.com/x', 'public-only').host,
      ).toBe('hooks.example.com');
      expect(
        assertTargetUrl('https://hooks.example.com/x', 'public-only').host,
      ).toBe('hooks.example.com');
      expect(
        assertTargetUrl('http://n8n.internal:5678/hook', 'private-allowed')
          .port,
      ).toBe('5678');
    });

    it('refuses credentials, local names and blocked literal addresses', () => {
      expect(() =>
        assertTargetUrl('https://user:pw@hooks.example.com', 'public-only'),
      ).toThrow(/credentials/);
      expect(() =>
        assertTargetUrl('https://localhost/hook', 'public-only'),
      ).toThrow(/local/);
      expect(() =>
        assertTargetUrl('http://localhost./hook', 'public-only'),
      ).toThrow(/local/);
      expect(() =>
        assertTargetUrl('https://169.254.169.254/latest', 'private-allowed'),
      ).toThrow(/private or local/);
      expect(() =>
        assertTargetUrl('https://[::1]/hook', 'public-only'),
      ).toThrow(/private or local/);
      expect(() =>
        assertTargetUrl('ftp://example.com', 'private-allowed'),
      ).toThrow(/http/);
    });
  });

  describe('lookup when saved', () => {
    const fail = (code: string) =>
      mockedLookupAsync.mockRejectedValue(
        Object.assign(new Error(`getaddrinfo ${code} x`), { code }),
      );

    it('accepts a name that does not resolve here', async () => {
      fail('ENOTFOUND');
      await expect(
        assertResolvesAllowed('http://n8n.corp.internal/hook', 'public-only'),
      ).resolves.toBeUndefined();
    });

    it('still fails on other lookup errors', async () => {
      fail('ECONNREFUSED');
      await expect(
        assertResolvesAllowed('https://hooks.example.com', 'public-only'),
      ).rejects.toThrow(/ECONNREFUSED/);
    });

    it('refuses a name that resolves to a blocked address', async () => {
      mockedLookupAsync.mockResolvedValue([{ address: '10.0.0.4', family: 4 }]);
      await expect(
        assertResolvesAllowed('https://hooks.example.com', 'public-only'),
      ).rejects.toThrow(/private or local/);
      await expect(
        assertResolvesAllowed('https://hooks.example.com', 'private-allowed'),
      ).resolves.toBeUndefined();
    });
  });

  describe('lookup at connect time', () => {
    const resolveTo = (...addresses: string[]) =>
      mockedLookup.mockImplementation((_host, _opts, cb) =>
        cb(
          null,
          addresses.map((address) => ({
            address,
            family: address.includes(':') ? 6 : 4,
          })),
        ),
      );

    it('connects to an allowed address', (done) => {
      resolveTo('93.184.216.34');
      guardedLookup('public-only')('example.com', {}, (error, address) => {
        expect(error).toBeNull();
        expect(address).toBe('93.184.216.34');
        done();
      });
    });

    it('refuses a name that resolves to a private address (rebinding)', (done) => {
      resolveTo('93.184.216.34', '10.0.0.7');
      guardedLookup('public-only')(
        'rebind.example.com',
        { all: true },
        (error) => {
          expect((error as NodeJS.ErrnoException).code).toBe('EBLOCKEDTARGET');
          done();
        },
      );
    });
  });
});
