import {
  IdentityUnavailableError,
  tokenRequest,
  iamWebConfig,
  needsRenewal,
  newFlow,
  renew,
  resetRenewCacheForTests,
  safeReturnTo,
  seal,
  sessionCookies,
  unseal,
} from "./session";

const env = {
  IAM_ISSUER_URL: "https://classifyre.example/iam/realms/classifyre/",
  IAM_INTERNAL_URL: "http://classifyre-iam:8080/iam",
  IAM_REALM: "classifyre",
  IAM_WEB_CLIENT_ID: "classifyre-web",
  IAM_WEB_CLIENT_SECRET: "client-secret",
  IAM_APP_URL: "https://classifyre.example",
};

function jwtExpiringIn(seconds: number): string {
  const part = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "none" })}.${part({ exp: Math.floor(Date.now() / 1000) + seconds })}.x`;
}

describe("web sign-in session", () => {
  const config = iamWebConfig(env);

  it("refuses to start without the identity server settings", () => {
    expect(() => iamWebConfig({})).toThrow(/IAM_ISSUER_URL/);
  });

  it("exchanges tokens in-cluster but sends browsers to the public issuer", () => {
    expect(config.tokenUrl).toBe(
      "http://classifyre-iam:8080/iam/realms/classifyre/protocol/openid-connect/token",
    );
    expect(config.issuerUrl).toBe(
      "https://classifyre.example/iam/realms/classifyre",
    );
    expect(config.secureCookies).toBe(true);
  });

  it("seals the refresh token so only this server can read it", () => {
    const sealed = seal(config, "refresh-token");
    expect(sealed).not.toContain("refresh-token");
    expect(unseal(config, sealed)).toBe("refresh-token");
    expect(unseal({ ...config, clientSecret: "other" }, sealed)).toBeNull();
    const tampered = `${sealed[0] === "A" ? "B" : "A"}${sealed.slice(1)}`;
    expect(unseal(config, tampered)).toBeNull();
  });

  it("makes a fresh PKCE verifier and state each time", () => {
    const a = newFlow();
    const b = newFlow();
    expect(a.verifier).not.toBe(b.verifier);
    expect(a.challenge).not.toBe(a.verifier);
    expect(a.state).not.toBe(b.state);
  });

  it("renews shortly before expiry", () => {
    expect(needsRenewal(jwtExpiringIn(600))).toBe(false);
    expect(needsRenewal(jwtExpiringIn(30))).toBe(true);
    expect(needsRenewal(undefined)).toBe(true);
  });

  it("returns only to paths inside the app", () => {
    expect(safeReturnTo("/acme/findings?x=1")).toBe("/acme/findings?x=1");
    expect(safeReturnTo("https://evil.example/")).toBe("/");
    expect(safeReturnTo("//evil.example/")).toBe("/");
    expect(safeReturnTo("/\\evil.example/")).toBe("/");
    expect(safeReturnTo("/\t/evil.example/")).toBe("/");
    expect(safeReturnTo(null)).toBe("/");
  });

  it("keeps the refresh token sealed in its cookie", () => {
    const cookies = sessionCookies(config, {
      access_token: "a.b.c",
      refresh_token: "r",
      expires_in: 300,
      refresh_expires_in: 1800,
    });
    expect(cookies.map((cookie) => cookie.name)).toEqual([
      "cf_session",
      "cf_refresh",
    ]);
    expect(cookies[1]?.value).not.toBe("r");
    expect(cookies.every((cookie) => cookie.maxAge === 1800)).toBe(true);
  });

  describe("when the identity server is away", () => {
    afterEach(() => jest.restoreAllMocks());

    it("tells a refused token (sign-in ended) from no answer (keep the session)", async () => {
      const fetchMock = jest.spyOn(global, "fetch");
      fetchMock.mockResolvedValueOnce(new Response("{}", { status: 400 }));
      await expect(tokenRequest(config, { grant_type: "refresh_token" })).resolves.toBeNull();

      fetchMock.mockResolvedValueOnce(new Response("", { status: 503 }));
      await expect(tokenRequest(config, { grant_type: "refresh_token" })).rejects.toBeInstanceOf(
        IdentityUnavailableError,
      );

      fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
      await expect(tokenRequest(config, { grant_type: "refresh_token" })).rejects.toBeInstanceOf(
        IdentityUnavailableError,
      );
    });
  });

  describe("Remember Me cookie lifetime and single-flight renew()", () => {
    afterEach(() => {
      jest.useRealTimers();
      jest.restoreAllMocks();
      resetRenewCacheForTests();
    });

    it("honors long Remember Me refresh_expires_in on session cookies", () => {
      const cookies = sessionCookies(config, {
        access_token: "a.b.c",
        refresh_token: "r",
        id_token: "i.d.t",
        expires_in: 300,
        refresh_expires_in: 1209600,
      });
      expect(cookies.map((cookie) => cookie.name)).toEqual([
        "cf_session",
        "cf_refresh",
        "cf_id",
      ]);
      expect(cookies.every((cookie) => cookie.maxAge === 1209600)).toBe(true);
    });

    it("forwards the public issuer host and protocol on backchannel token requests", async () => {
      const lanConfig = iamWebConfig({
        ...env,
        IAM_ISSUER_URL: "http://mac.local:3000/iam/realms/classifyre",
        IAM_INTERNAL_URL: "http://localhost:8280/iam",
        IAM_APP_URL: "http://mac.local:3000",
      });
      const fetchMock = jest.spyOn(global, "fetch").mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            access_token: "a.b.c",
            expires_in: 300,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

      await tokenRequest(lanConfig, {
        grant_type: "refresh_token",
        refresh_token: "rt-1",
      });

      expect(fetchMock).toHaveBeenCalledWith(
        "http://localhost:8280/iam/realms/classifyre/protocol/openid-connect/token",
        expect.objectContaining({
          headers: expect.objectContaining({
            "X-Forwarded-Host": "mac.local:3000",
            "X-Forwarded-Proto": "http",
          }),
        }),
      );
    });

    it("coalesces concurrent renew() calls for the same refresh token into one token request", async () => {
      let resolveFetch!: (res: Response) => void;
      const fetchMock = jest.spyOn(global, "fetch").mockImplementation(
        () =>
          new Promise<Response>((resolve) => {
            resolveFetch = resolve;
          }),
      );

      const sealedA = seal(config, "rt-1");
      const sealedB = seal(config, "rt-1");
      const p1 = renew(config, sealedA);
      const p2 = renew(config, sealedB);

      resolveFetch(
        new Response(
          JSON.stringify({
            access_token: "new-access",
            refresh_token: "rt-2",
            expires_in: 300,
            refresh_expires_in: 1209600,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

      const [r1, r2] = await Promise.all([p1, p2]);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(r1).toEqual(r2);
      expect(r1?.refresh_token).toBe("rt-2");
    });

    it("reuses a successful renew() result briefly to absorb duplicate rotation requests", async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date("2026-12-01T10:00:00Z"));
      const fetchMock = jest.spyOn(global, "fetch").mockImplementation(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              access_token: "new-access",
              refresh_token: "rt-2",
              expires_in: 300,
              refresh_expires_in: 1209600,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        ),
      );

      const sealed = seal(config, "rt-1");
      await renew(config, sealed);
      await renew(config, sealed);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      jest.advanceTimersByTime(6_000);
      await renew(config, sealed);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("does not cache refused (null) or unavailable (503) renew() outcomes", async () => {
      const fetchMock = jest
        .spyOn(global, "fetch")
        .mockResolvedValueOnce(new Response("{}", { status: 400 }))
        .mockResolvedValueOnce(new Response("{}", { status: 400 }))
        .mockResolvedValueOnce(new Response("", { status: 503 }))
        .mockResolvedValueOnce(new Response("", { status: 503 }));

      const sealedRefused = seal(config, "rt-bad");
      await expect(renew(config, sealedRefused)).resolves.toBeNull();
      await expect(renew(config, sealedRefused)).resolves.toBeNull();

      const sealedUnavailable = seal(config, "rt-503");
      await expect(renew(config, sealedUnavailable)).rejects.toBeInstanceOf(
        IdentityUnavailableError,
      );
      await expect(renew(config, sealedUnavailable)).rejects.toBeInstanceOf(
        IdentityUnavailableError,
      );
      expect(fetchMock).toHaveBeenCalledTimes(4);
    });
  });
});
