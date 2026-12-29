import { withStorageDetectors } from './storage-detectors';

const own = {
  type: 'WORKFLOW',
  detectors: [
    { type: 'PII', enabled: true, config: { mine: true } },
    { type: 'SECRETS', enabled: true },
    { type: 'YARA', enabled: false },
    { type: 'CUSTOM', enabled: true, custom_detector_key: 'a' },
  ],
  custom_detectors: ['c-1'],
};

describe(withStorageDetectors.name, () => {
  it('adds those of the storage, whose settings count', () => {
    const merged = withStorageDetectors(own, {
      detectors: [
        { type: 'pii', config: { strict: true } },
        { type: 'YARA', enabled: true },
        { type: 'BROKEN_LINKS', enabled: false },
        { type: 'CUSTOM', custom_detector_key: 'b' },
      ],
      custom_detectors: ['c-1', 'c-2'],
    });
    expect(merged.detectors).toEqual([
      { type: 'pii', config: { strict: true } },
      { type: 'YARA', enabled: true },
      { type: 'CUSTOM', custom_detector_key: 'b' },
      { type: 'SECRETS', enabled: true },
      { type: 'CUSTOM', enabled: true, custom_detector_key: 'a' },
    ]);
    expect(merged.custom_detectors).toEqual(['c-1', 'c-2']);
  });

  it('changes nothing where the storage has none', () => {
    expect(withStorageDetectors(own, { detectors: [] })).toBe(own);
    expect(withStorageDetectors(own, null)).toBe(own);
    // PII switched off in the bucket's own scans stays on for results.
    expect(
      withStorageDetectors(own, {
        detectors: [{ type: 'PII', enabled: false }],
      }),
    ).toBe(own);
  });
});
