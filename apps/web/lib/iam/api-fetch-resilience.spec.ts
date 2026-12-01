import { setUnauthorizedHandler } from "@workspace/api-client";
import { request as semanticRequest } from "@/lib/semantic-api";
import { listSourceFiles } from "@/lib/source-files-api";

describe("hand-written API clients recover from 401 via resilientFetch", () => {
  afterEach(() => {
    setUnauthorizedHandler(null);
    jest.restoreAllMocks();
  });

  it("retries semantic-api request() after unauthorized handler refreshes session", async () => {
    const handler = jest.fn().mockResolvedValue(true);
    setUnauthorizedHandler(handler);

    const fetchMock = jest
      .spyOn(global, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: "SIGN_IN_REQUIRED" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ items: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );

    const result = await semanticRequest<{ items: unknown[] }>("GET", "/terms");
    expect(result).toEqual({ items: [] });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("retries source-files-api listSourceFiles() after unauthorized handler refreshes session", async () => {
    const handler = jest.fn().mockResolvedValue(true);
    setUnauthorizedHandler(handler);

    const fetchMock = jest
      .spyOn(global, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: "SIGN_IN_REQUIRED" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );

    const files = await listSourceFiles("src-1");
    expect(files).toEqual([]);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
