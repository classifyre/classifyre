import {
  AGENT_CLIENTS,
  isLocalAddress,
  setupSteps,
  usableConnections,
} from "./agent-clients";

const at = { url: "https://data.example.com/mcp/", token: "clfy_1234567.abc" };

describe("setupSteps", () => {
  it("gives every client the address and the token once", () => {
    for (const client of AGENT_CLIENTS) {
      const steps = setupSteps(client, at);
      const count = (part: string) =>
        steps.filter((step) => step.text.includes(part)).length;
      expect(count(at.url)).toBe(1);
      expect(count(at.token)).toBe(1);
    }
  });

  it("keeps the token out of files people commit", () => {
    const [file] = setupSteps("copilot", at);
    expect(JSON.parse(file!.text)).toEqual({
      mcpServers: {
        classifyre: {
          type: "http",
          url: at.url,
          headers: { Authorization: "Bearer ${CLASSIFYRE_TOKEN}" },
        },
      },
    });
  });
});

it("offers one's own working connections, the ready and last used first", () => {
  const token = (
    name: string,
    over: Partial<Parameters<typeof usableConnections>[0][number]> = {},
  ) => ({
    name,
    mine: true,
    isActive: true,
    workspaceIds: null as string[] | null,
    lastUsedAt: null as Date | null,
    createdAt: new Date("2026-12-01"),
    ...over,
  });
  const offered = usableConnections(
    [
      token("elsewhere", {
        workspaceIds: ["w-2"],
        lastUsedAt: new Date("2026-12-24"),
      }),
      token("never used", { createdAt: new Date("2026-12-23") }),
      token("used", {
        workspaceIds: ["w-1"],
        lastUsedAt: new Date("2026-12-02"),
      }),
      token("used today", { lastUsedAt: new Date("2026-12-24") }),
      token("revoked", { isActive: false }),
      token("somebody else's", { mine: false }),
    ],
    "w-1",
  );
  expect(offered.map(({ name }) => name)).toEqual([
    "used today",
    "used",
    "never used",
    "elsewhere",
  ]);
});

it("knows an address the internet cannot reach", () => {
  for (const url of [
    "http://localhost:3000/mcp/",
    "http://mac.local:3000/mcp/",
    "http://192.168.1.4/mcp/",
    "http://172.20.0.1/mcp/",
  ]) {
    expect(isLocalAddress(url)).toBe(true);
  }
  expect(isLocalAddress(at.url)).toBe(false);
  expect(isLocalAddress("http://172.40.0.1/mcp/")).toBe(false);
});
