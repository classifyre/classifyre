import { decimalCell } from "./arrow-decimal";

describe("decimalCell", () => {
  it("applies the scale to Arrow's unscaled digits", () => {
    expect(decimalCell("601649", 2)).toBe(6016.49);
    expect(decimalCell("-1234", 2)).toBe(-12.34);
    expect(decimalCell("5", 3)).toBe(0.005);
    expect(decimalCell("-5", 3)).toBe(-0.005);
    expect(decimalCell("42", 0)).toBe(42);
  });

  it("keeps digits a number cannot hold exactly as text", () => {
    expect(decimalCell("123456789012345678901", 2)).toBe("1234567890123456789.01");
    expect(decimalCell("-123456789012345678901", 4)).toBe("-12345678901234567.8901");
  });
});
