import { readBoundedBody } from "./bounded-body";

function chunkedRequest(chunks: Uint8Array[]): Request {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
  return new Request("http://localhost/test", {
    method: "POST",
    body: stream,
    // @ts-expect-error Node fetch Request duplex option
    duplex: "half",
  });
}

describe("readBoundedBody", () => {
  it("reads bodies within the byte limit", async () => {
    const req = chunkedRequest([
      new TextEncoder().encode("hello "),
      new TextEncoder().encode("world"),
    ]);
    const result = await readBoundedBody(req, 32);
    expect(result).toBeInstanceOf(Uint8Array);
    expect(new TextDecoder().decode(result as Uint8Array)).toBe("hello world");
  });

  it("rejects requests whose declared Content-Length exceeds maxBytes", async () => {
    const req = new Request("http://localhost/test", {
      method: "POST",
      headers: { "content-length": "999999" },
      body: "small",
    });
    expect(await readBoundedBody(req, 64)).toBe("too_large");
  });

  it("rejects chunked streams exceeding maxBytes even without Content-Length", async () => {
    const req = chunkedRequest([new Uint8Array(40), new Uint8Array(40)]);
    expect(await readBoundedBody(req, 64)).toBe("too_large");
  });
});
