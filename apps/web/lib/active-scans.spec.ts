import { api, ResponseError } from "@workspace/api-client";
import {
  findActiveScanIds,
  isScanAlreadyRunning,
  stopScans,
} from "./active-scans";

jest.mock("@workspace/api-client", () => {
  class MockResponseError extends Error {
    constructor(public response: { status: number }) {
      super("ResponseError");
    }
  }
  return {
    api: {
      runners: {
        cliRunnerControllerListRunners: jest.fn(),
        cliRunnerControllerStopRunner: jest.fn(),
      },
    },
    ResponseError: MockResponseError,
  };
});

const listRunners = api.runners
  .cliRunnerControllerListRunners as jest.MockedFunction<
  typeof api.runners.cliRunnerControllerListRunners
>;
const stopRunner = api.runners
  .cliRunnerControllerStopRunner as jest.MockedFunction<
  typeof api.runners.cliRunnerControllerStopRunner
>;

beforeEach(() => {
  jest.clearAllMocks();
});

describe("active-scans", () => {
  it("combines running and pending scan ids for a source", async () => {
    listRunners
      .mockResolvedValueOnce({
        runners: [{ id: "run-1" }],
        total: 1,
        skip: 0,
        take: 20,
      } as never)
      .mockResolvedValueOnce({
        runners: [{ id: "run-2" }],
        total: 1,
        skip: 0,
        take: 20,
      } as never);

    await expect(findActiveScanIds("src-1")).resolves.toEqual([
      "run-1",
      "run-2",
    ]);
    expect(listRunners).toHaveBeenCalledWith({
      sourceId: "src-1",
      status: "RUNNING",
      take: 20,
    });
    expect(listRunners).toHaveBeenCalledWith({
      sourceId: "src-1",
      status: "PENDING",
      take: 20,
    });
  });

  it("stops every scan without failing if one already ended", async () => {
    stopRunner
      .mockRejectedValueOnce(new Error("already stopped"))
      .mockResolvedValueOnce({} as never);

    await expect(stopScans(["run-1", "run-2"])).resolves.toBeUndefined();
    expect(stopRunner).toHaveBeenCalledWith({ runnerId: "run-1" });
    expect(stopRunner).toHaveBeenCalledWith({ runnerId: "run-2" });
  });

  it("recognizes 409 conflict as scan already running", () => {
    expect(
      isScanAlreadyRunning(new ResponseError({ status: 409 } as Response)),
    ).toBe(true);
    expect(
      isScanAlreadyRunning(new ResponseError({ status: 500 } as Response)),
    ).toBe(false);
    expect(isScanAlreadyRunning(new Error("boom"))).toBe(false);
  });
});
