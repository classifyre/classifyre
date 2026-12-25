import {
  hashCallbackToken,
  isCallbackToken,
  newCallbackToken,
} from './callback-token';

describe('callback tokens', () => {
  it('knows its own token and no other', () => {
    const { token, hash } = newCallbackToken();
    expect(hash).toBe(hashCallbackToken(token));
    expect(isCallbackToken(hash, token)).toBe(true);
    expect(isCallbackToken(hash, newCallbackToken().token)).toBe(false);
  });

  it.each([
    [null, 'token'],
    ['', 'token'],
    [hashCallbackToken('token'), undefined],
    [hashCallbackToken(''), ''],
    ['not-a-hash', 'token'],
  ])('is never open: %s, %s', (hash, token) => {
    expect(isCallbackToken(hash, token)).toBe(false);
  });
});
