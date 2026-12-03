import type * as React from "react";

/**
 * Props for an input that holds a secret (an API key, a database password, a
 * token) without being a `type="password"` input.
 *
 * Why not `type="password"`: browsers offer to *save* a password field's value
 * as a login the moment a page that has one is saved or navigated away from —
 * and `autoComplete="off"` does not stop it (`new-password` makes it worse).
 * Saving a source is not signing in: the value belongs to some other system,
 * and the browser must neither keep it nor offer it back on the next form.
 *
 * A text input shown as dots (`-webkit-text-security`, supported by Chrome,
 * Safari and Firefox 114+) is not a credential field to the browser, so
 * there is nothing to offer to save. The `data-*` flags tell password-manager
 * extensions the same. The trade-off, and the reason this is not used for
 * logins: the dots do not stop someone copying the value out of the field.
 */
export const SECRET_INPUT_PROPS = {
  type: "text",
  autoComplete: "off",
  autoCapitalize: "off",
  autoCorrect: "off",
  spellCheck: false,
  "data-lpignore": "true",
  "data-1p-ignore": "true",
  "data-bwignore": "true",
  "data-form-type": "other",
} as const;

/** Shows the characters of a text input as dots. */
export const SECRET_MASK_STYLE = {
  WebkitTextSecurity: "disc",
} as React.CSSProperties;
