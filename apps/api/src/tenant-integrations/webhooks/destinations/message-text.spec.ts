import {
  clip,
  escapeDiscord,
  escapeHtml,
  escapeSlack,
  formatDuration,
  formatUtc,
  humanize,
  redactSecrets,
  slackLinkUrl,
} from './message-text';

describe('message text', () => {
  describe('clip', () => {
    it('leaves short text alone', () => {
      expect(clip('Finance share', 20)).toBe('Finance share');
    });

    it('cuts to the limit, ellipsis included', () => {
      const cut = clip('abcdefghij', 5);
      expect(cut).toBe('abcd…');
      expect([...cut]).toHaveLength(5);
    });

    it('never cuts an emoji in half', () => {
      expect(clip('🔴🔴🔴🔴', 3)).toBe('🔴🔴…');
    });

    it('gives nothing for a limit of zero', () => {
      expect(clip('abc', 0)).toBe('');
    });
  });

  it('escapes HTML so a name cannot become a tag', () => {
    expect(escapeHtml('<b>"x" & y</b>')).toBe(
      '&lt;b&gt;&quot;x&quot; &amp; y&lt;/b&gt;',
    );
  });

  it('escapes Slack control characters so a name cannot mention a channel', () => {
    expect(escapeSlack('<!channel> & <http://x|y>')).toBe(
      '&lt;!channel&gt; &amp; &lt;http://x|y&gt;',
    );
  });

  it('keeps a Slack link URL from ending the link early', () => {
    expect(slackLinkUrl('https://x.test/a|b>c<d')).toBe(
      'https://x.test/a%7Cb%3Ec%3Cd',
    );
  });

  it('escapes Discord markdown', () => {
    expect(escapeDiscord('**bold** [link](http://x) `code`')).toBe(
      '\\*\\*bold\\*\\* \\[link\\]\\(http://x\\) \\`code\\`',
    );
  });

  it.each([
    ['assetsCreated', 'Assets created'],
    ['access_request', 'Access request'],
    ['scan.failed', 'Scan failed'],
    ['HIGH', 'High'],
    ['', ''],
  ])('humanizes %s', (key, words) => {
    expect(humanize(key)).toBe(words);
  });

  it.each([
    [850, '850 ms'],
    [41_200, '41 s'],
    [184_220, '3 min 4 s'],
    [120_000, '2 min'],
    [7_500_000, '2 h 5 min'],
    [7_200_000, '2 h'],
  ])('formats %d ms as %s', (ms, text) => {
    expect(formatDuration(ms)).toBe(text);
  });

  it('formats a time in UTC, and passes through what is not one', () => {
    expect(formatUtc('2026-12-09T14:03:27.512Z')).toBe('2026-12-09 14:03 UTC');
    expect(formatUtc('soon')).toBe('soon');
  });

  it('redacts secrets from a text, leaving short values alone', () => {
    expect(
      redactSecrets('POST /bot123:SECRETTOKEN/sendMessage failed', [
        '123:SECRETTOKEN',
        'abc',
      ]),
    ).toBe('POST /bot…/sendMessage failed');
    expect(redactSecrets(null, ['x'])).toBeNull();
  });
});
