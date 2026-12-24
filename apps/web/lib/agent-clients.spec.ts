import {
  AGENT_CLIENTS,
  isLocalAddress,
  masked,
  setupSteps,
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
      // What holds the token is marked, so the screen can mask it.
      for (const step of steps) {
        expect(Boolean(step.secret)).toBe(step.text.includes(at.token));
      }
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

it("masks the token on screen", () => {
  expect(masked(`Bearer ${at.token}`, at.token)).toBe("Bearer clfy_123…");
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
