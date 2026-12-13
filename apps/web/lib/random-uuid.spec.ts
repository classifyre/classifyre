import { randomUuid } from "./random-uuid";

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("randomUuid", () => {
  const native = crypto.randomUUID;

  // Browsers leave randomUUID out on plain http (anything but localhost).
  beforeEach(() => {
    Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true });
  });
  afterEach(() => {
    Object.defineProperty(crypto, "randomUUID", { value: native, configurable: true });
  });

  it("returns a v4 UUID without crypto.randomUUID", () => {
    expect(randomUuid()).toMatch(V4);
  });

  it("does not repeat", () => {
    const ids = new Set(Array.from({ length: 1000 }, () => randomUuid()));
    expect(ids.size).toBe(1000);
  });
});
