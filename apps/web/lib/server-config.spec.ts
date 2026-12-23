import { getServerConfig, loadServerConfig } from "./server-config";

const ENV_KEYS = [
  "RUNNER_LOG_DIR",
  "S3_CONFIGURED",
  "S3_BUCKET",
  "UPLOADED_FILES_DIR",
  "CLASSIFYRE_ALLINONE",
  "INTERNAL_API_URL",
  "API_URL",
  "NEXT_PUBLIC_API_URL",
] as const;

describe("server-config", () => {
  const saved: Record<string, string | undefined> = {};
  const originalFetch = global.fetch;

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      saved[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    global.fetch = originalFetch;
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });

  it("disables file uploads by default when S3 and all-in-one are unset", () => {
    expect(getServerConfig()).toEqual({
      logsPersisted: false,
      fileUploadsEnabled: false,
      fileUploadsDisabledReason: "s3_not_configured",
    });
  });

  it("enables file uploads when S3_CONFIGURED=true or CLASSIFYRE_ALLINONE=1", () => {
    process.env.S3_CONFIGURED = "true";
    expect(getServerConfig()).toEqual({
      logsPersisted: true,
      fileUploadsEnabled: true,
      fileUploadsDisabledReason: null,
    });

    delete process.env.S3_CONFIGURED;
    process.env.CLASSIFYRE_ALLINONE = "1";
    expect(getServerConfig()).toEqual({
      logsPersisted: false,
      fileUploadsEnabled: true,
      fileUploadsDisabledReason: null,
    });
  });

  it("uses the live API health payload when reachable", async () => {
    process.env.API_URL = "http://api.test";
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: "ok",
        fileUploads: {
          enabled: false,
          mode: "disabled",
          reason: "local_dir_unwritable",
        },
      }),
    }) as unknown as typeof fetch;

    await expect(loadServerConfig()).resolves.toEqual({
      logsPersisted: false,
      fileUploadsEnabled: false,
      fileUploadsDisabledReason: "local_dir_unwritable",
    });

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: "ok",
        fileUploads: { enabled: true, mode: "s3", reason: null },
      }),
    }) as unknown as typeof fetch;

    await expect(loadServerConfig()).resolves.toEqual({
      logsPersisted: false,
      fileUploadsEnabled: true,
      fileUploadsDisabledReason: null,
    });
  });
});
