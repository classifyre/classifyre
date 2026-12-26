import { getServerConfig } from "./server-config";

const KEYS = ["RUNNER_LOG_DIR", "S3_CONFIGURED", "S3_BUCKET"] as const;

describe("server-config", () => {
  const saved = KEYS.map((key) => [key, process.env[key]] as const);
  beforeEach(() => KEYS.forEach((key) => delete process.env[key]));
  afterAll(() =>
    saved.forEach(([key, value]) => {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }),
  );

  it.each([
    [{}, false],
    [{ RUNNER_LOG_DIR: "/data/runner-logs" }, true],
    [{ S3_CONFIGURED: "true" }, true],
    [{ S3_BUCKET: "logs" }, true],
    [{ S3_CONFIGURED: "false", S3_BUCKET: "logs" }, false],
  ])("knows from %j whether scan logs are kept", (env, logsPersisted) => {
    Object.assign(process.env, env);
    expect(getServerConfig()).toEqual({ logsPersisted });
  });
});
