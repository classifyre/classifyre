import { NextRequest } from "next/server";
import { checkDeploymentReadiness } from "@/lib/iam/readiness";
import {
  REFRESH_COOKIE,
  SESSION_COOKIE,
  iamWebConfig,
  seal,
} from "@/lib/iam/session";
import { config as proxyConfig, proxy } from "@/proxy";

jest.mock("@/lib/iam/readiness", () => ({
  checkDeploymentReadiness: jest.fn(),
}));

const mockedReadiness = checkDeploymentReadiness as jest.MockedFunction<
  typeof checkDeploymentReadiness
>;

function makeRequest(path: string, cookies: Record<string, string> = {}) {
  const cookieHeader = Object.entries(cookies)
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
  return new NextRequest(`http://localhost:3000${path}`, {
    headers: cookieHeader ? { cookie: cookieHeader } : undefined,
  });
}

describe("web proxy", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    process.env.IAM_ISSUER_URL = "http://localhost:3000/iam/realms/classifyre";
    process.env.IAM_REALM = "classifyre";
    process.env.IAM_WEB_CLIENT_ID = "classifyre-web";
    process.env.IAM_WEB_CLIENT_SECRET = "secret";
    process.env.IAM_APP_URL = "http://localhost:3000";
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("does not call the token endpoint when cf_session is expired and cf_refresh is present", async () => {
    const fetchMock = jest.spyOn(global, "fetch");
    const expiredJwt = `${Buffer.from('{"alg":"none"}').toString("base64url")}.${Buffer.from('{"exp":1}').toString("base64url")}.x`;
    const sealedRefresh = seal(iamWebConfig(), "real-refresh-token");

    const response = await proxy(
      makeRequest("/acme/findings", {
        [SESSION_COOKIE]: expiredJwt,
        [REFRESH_COOKIE]: sealedRefresh,
      }),
    );

    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockedReadiness).not.toHaveBeenCalled();
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it("checks readiness and rewrites to /auth/starting/ on unauthenticated page load when not ready", async () => {
    mockedReadiness.mockResolvedValue({ ready: false, checks: {} as never });

    const response = await proxy(makeRequest("/acme/findings?tab=1"));

    expect(mockedReadiness).toHaveBeenCalledTimes(1);
    const rewrite = response.headers.get("x-middleware-rewrite");
    expect(rewrite).toContain("/auth/starting");
    expect(rewrite).toContain("returnTo=%2Facme%2Ffindings%3Ftab%3D1");
  });

  it("passes through unauthenticated page loads when deployment is ready", async () => {
    mockedReadiness.mockResolvedValue({ ready: true, checks: {} as never });

    const response = await proxy(makeRequest("/"));

    expect(mockedReadiness).toHaveBeenCalledTimes(1);
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it("excludes /api/ from the proxy matcher", () => {
    const pattern = new RegExp(`^${proxyConfig.matcher[0]!.source}$`);
    expect(pattern.test("/api/namespaces")).toBe(false);
    expect(pattern.test("/acme/findings")).toBe(true);
  });
});
