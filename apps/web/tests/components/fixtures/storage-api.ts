import type { StorageOptionsDto } from "@workspace/api-client";

const LAKE = { id: "s3-1", name: "Lake", bucket: "raw", reason: null };

type Page = {
  route: (
    url: RegExp,
    handler: (route: {
      request: () => {
        url: () => string;
        method: () => string;
        postDataJSON: () => unknown;
      };
      fulfill: (response: {
        status: number;
        contentType: string;
        body: string;
      }) => Promise<void>;
    }) => unknown,
  ) => Promise<unknown>;
};

/** The storage part of the API; `calls` holds what was changed, in order. */
export async function mockStorage(
  page: Page,
  {
    capabilities = ["source.manage", "workflow.manage"],
    works = true,
    ...options
  }: Partial<StorageOptionsDto> & {
    capabilities?: string[];
    works?: boolean;
  } = {},
) {
  const answer: { options: StorageOptionsDto } = {
    options: {
      localUploads: false,
      localWorkflows: false,
      sources: [LAKE],
      closed: 0,
      ...options,
    },
  };
  const calls: { what: string; body: unknown }[] = [];
  let asked = { sourceId: "s3-1", bucket: "raw" };
  await page.route(/\/api\//, (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const method = request.method();
    const json = (body: unknown, status = 200) =>
      route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    const note = (what: string) => {
      let body: unknown = null;
      try {
        body = request.postDataJSON();
      } catch {
        // A file.
      }
      calls.push({ what, body });
      return body;
    };
    const place = () => ({ id: "p-1", sourceName: "Lake", ...asked });
    if (pathname.endsWith("/me")) {
      return json({ actor: { id: "user:ct", kind: "person" }, capabilities });
    }
    if (pathname.endsWith("/storage/options")) return json(answer.options);
    if (pathname.endsWith("/storage/places")) {
      asked = note("test") as typeof asked;
      return json({ ...place(), test: { status: "RUNNING", logs: [] } }, 202);
    }
    if (/\/storage\/places\/[^/]+$/.test(pathname))
      return json({
        ...place(),
        test: works
          ? { status: "SUCCESS", logs: [], result: { files: 12 } }
          : { status: "FAILURE", logs: [], message: "No bucket called raw" },
      });
    if (pathname.endsWith("/sources/src-1")) {
      if (method === "PUT") note("source");
      return json({ id: "src-1", name: "Files", type: "SANDBOX" });
    }
    if (/\/sources\/src-1\/files$/.test(pathname)) {
      note("upload");
      return json(FILE, 201);
    }
    if (/\/workflows$/.test(pathname) && method === "POST") {
      note("create");
      return json({ ...WORKFLOW }, 201);
    }
    if (/\/workflows\/w-1$/.test(pathname)) {
      note("save");
      return json(WORKFLOW);
    }
    if (pathname.endsWith("/workflow-engines")) return json([]);
    return json({ sources: [], items: [], tables: [] });
  });
  return { calls, answer };
}

const WORKFLOW = {
  id: "w-1",
  name: "Totals",
  revision: 1,
  cells: [],
  inputs: [],
  outputs: [],
  packages: [],
  variables: {},
  secretNames: [],
  results: [],
  dataProducts: [],
  scheduleEnabled: false,
};

export const FILE = {
  id: "file-1",
  sourceId: "src-1",
  fileName: "customers.csv",
  declaredMimeType: "text/csv",
  fileExtension: ".csv",
  fileSizeBytes: 1024,
  contentHash: "a".repeat(64),
  createdAt: "2026-12-23T00:00:00.000Z",
  updatedAt: "2026-12-23T00:00:00.000Z",
};
