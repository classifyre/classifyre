import { jaroWinkler, metaphoneCode, tokenize } from './fuzzy';

describe('fuzzy', () => {
  describe('tokenize', () => {
    it('splits on whitespace, underscores, and punctuation into lowercase tokens', () => {
      expect(tokenize('John Smith')).toEqual(['john', 'smith']);
      expect(tokenize("O'Brien-Jones 123")).toEqual(["o'brien-jones", '123']);
      expect(tokenize('  foo_bar, baz!  ')).toEqual(['foo', 'bar', 'baz']);
      expect(tokenize('')).toEqual([]);
    });
  });

  describe('metaphoneCode', () => {
    it('produces identical primary codes for phonetically equivalent names', () => {
      expect(metaphoneCode('smith')).toBe('SM0');
      expect(metaphoneCode('smyth')).toBe('SM0');
      expect(metaphoneCode('john')).toBe('JN');
      expect(metaphoneCode('jon')).toBe('JN');
      expect(metaphoneCode('robert')).toBe('RPRT');
      expect(metaphoneCode('robbert')).toBe('RPRT');
      expect(metaphoneCode('jones')).toBe('JNS');
      expect(metaphoneCode('jonez')).toBe('JNS');
      expect(metaphoneCode('catherine')).toBe('K0RN');
      expect(metaphoneCode('katherine')).toBe('K0RN');
      expect(metaphoneCode('wright')).toBe('RT');
      expect(metaphoneCode('right')).toBe('RT');
      expect(metaphoneCode('knight')).toBe('NT');
      expect(metaphoneCode('night')).toBe('NT');
      expect(metaphoneCode('philip')).toBe('FLP');
      expect(metaphoneCode('phillip')).toBe('FLP');
    });

    it('matches standard Double Metaphone primary codes across edge cases', () => {
      expect(metaphoneCode('alice')).toBe('ALS');
      expect(metaphoneCode('schmidt')).toBe('XMT');
      expect(metaphoneCode('george')).toBe('JRJ');
      expect(metaphoneCode('church')).toBe('XRX');
      expect(metaphoneCode('science')).toBe('SNS');
      expect(metaphoneCode('xavier')).toBe('SF');
      expect(metaphoneCode('jose')).toBe('HS');
      expect(metaphoneCode('white')).toBe('AT');
      expect(metaphoneCode('edge')).toBe('AJ');
      expect(metaphoneCode('thomas')).toBe('TMS');
    });

    it('returns null for empty or purely numeric tokens', () => {
      expect(metaphoneCode('')).toBeNull();
      expect(metaphoneCode('12345')).toBeNull();
    });
  });

  describe('jaroWinkler', () => {
    it('matches standard Jaro-Winkler similarity scores', () => {
      expect(jaroWinkler('john', 'john')).toBe(1);
      expect(jaroWinkler('', '')).toBe(1);
      expect(jaroWinkler('', 'john')).toBe(0);
      expect(jaroWinkler('john', 'zxqwerty')).toBe(0);
      expect(jaroWinkler('abc', 'ABC')).toBe(0);
      expect(jaroWinkler('john', 'jon')).toBeCloseTo(0.933333, 5);
      expect(jaroWinkler('smith', 'smyth')).toBeCloseTo(0.893333, 5);
      expect(jaroWinkler('MARTHA', 'MARHTA')).toBeCloseTo(0.961111, 5);
      expect(jaroWinkler('DIXON', 'DICKSONX')).toBeCloseTo(0.813333, 5);
      expect(jaroWinkler('JELLYFISH', 'SMELLYFISH')).toBeCloseTo(0.896296, 5);
    });
  });
});
