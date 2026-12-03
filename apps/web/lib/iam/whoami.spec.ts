import { userScopeFromTokens } from "./whoami";

function jwt(claims: Record<string, unknown>): string {
  const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${encode({ alg: "none" })}.${encode(claims)}.signature`;
}

describe("userScopeFromTokens", () => {
  it("is null when nobody is signed in", () => {
    expect(userScopeFromTokens([undefined, undefined])).toBeNull();
    expect(userScopeFromTokens([])).toBeNull();
  });

  it("is null for tokens it cannot read", () => {
    expect(userScopeFromTokens(["not-a-jwt", "a.b.c"])).toBeNull();
  });

  it("names the person by their subject", () => {
    expect(userScopeFromTokens([jwt({ sub: "user-1" })])).toBe("user-1");
  });

  it("adds the tenant when the token was issued for exactly one", () => {
    expect(
      userScopeFromTokens([
        jwt({ sub: "user-1", organization: { acme: { id: "org-1" } } }),
      ]),
    ).toBe("user-1@acme");
    expect(
      userScopeFromTokens([jwt({ sub: "user-1", organization: ["acme"] })]),
    ).toBe("user-1@acme");
  });

  it("does not guess a tenant when the token names several", () => {
    expect(
      userScopeFromTokens([
        jwt({ sub: "user-1", organization: { acme: {}, globex: {} } }),
      ]),
    ).toBe("user-1");
  });

  it("falls back to the next token for what the first lacks", () => {
    const expiredAccess = undefined;
    const idToken = jwt({ sub: "user-1", organization: { acme: {} } });
    expect(userScopeFromTokens([expiredAccess, idToken])).toBe("user-1@acme");
    expect(
      userScopeFromTokens([jwt({ sub: "user-1" }), idToken]),
    ).toBe("user-1@acme");
  });
});
