/** Up to this many digits a JavaScript number holds a decimal exactly. */
const EXACT_DIGITS = 15;

/**
 * A decimal from Arrow, which hands back the unscaled integer (`601649` for
 * 6016.49 at scale 2): the value with its point in place, as a number while
 * a number can hold it exactly, else as text.
 */
export function decimalCell(digits: string, scale: number): number | string {
  const negative = digits.startsWith("-");
  const bare = negative ? digits.slice(1) : digits;
  const padded = bare.padStart(scale + 1, "0");
  const whole = padded.slice(0, padded.length - scale) || "0";
  const fraction = scale > 0 ? padded.slice(padded.length - scale) : "";
  const text = `${negative ? "-" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
  return bare.replace(/^0+/, "").length <= EXACT_DIGITS ? Number(text) : text;
}
