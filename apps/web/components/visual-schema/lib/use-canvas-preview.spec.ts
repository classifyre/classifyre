import type { QueryRows } from "@/lib/data-query";
import {
  createPreviewController,
  peekSqlOf,
  previewSqlOf,
  type PreviewState,
} from "./use-canvas-preview";

const rows = (value: string): QueryRows => ({
  columns: [{ name: "v", type: "VARCHAR" }],
  rows: [[value]],
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("canvas preview", () => {
  it("wraps the result SQL with a limit of 20", () => {
    expect(previewSqlOf("SELECT d.region\nFROM shop.crm.deals d;\n")).toBe(
      "SELECT * FROM (\nSELECT d.region\nFROM shop.crm.deals d\n) AS preview LIMIT 20",
    );
  });

  it("peeks a table's kept columns, or all of them", () => {
    expect(
      peekSqlOf({ sqlName: "shop.crm.deals", keep: ["region", "Order Total"] }),
    ).toBe('SELECT region, "Order Total" FROM shop.crm.deals LIMIT 20');
    expect(peekSqlOf({ sqlName: "shop.crm.deals", keep: [] })).toBe(
      "SELECT * FROM shop.crm.deals LIMIT 20",
    );
  });

  it("the later run wins", async () => {
    const first = deferred<QueryRows>();
    const second = deferred<QueryRows>();
    const pending = [first, second];
    const states: PreviewState[] = [];
    const controller = createPreviewController(
      () => pending.shift()!.promise,
      (state) => states.push(state),
    );
    controller.run("SELECT 1");
    controller.run("SELECT 2");
    second.resolve(rows("second"));
    await second.promise;
    await Promise.resolve();
    first.resolve(rows("first"));
    await first.promise;
    await Promise.resolve();
    const last = states.at(-1)!;
    expect(last.status).toBe("done");
    expect(last.rows?.rows).toEqual([["second"]]);
    expect(last.ranSql).toBe(previewSqlOf("SELECT 2"));
  });

  it("an error is kept as state", async () => {
    const states: PreviewState[] = [];
    const controller = createPreviewController(
      () => Promise.reject(new Error("You can't read shop.crm.deals")),
      (state) => states.push(state),
    );
    controller.run("SELECT 1");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(states.at(-1)).toMatchObject({
      status: "error",
      error: "You can't read shop.crm.deals",
    });
  });

  it("a peek runs as written", async () => {
    const seen: string[] = [];
    const controller = createPreviewController(
      async (sql) => {
        seen.push(sql);
        return rows("x");
      },
      () => undefined,
    );
    controller.run("SELECT * FROM shop.crm.deals LIMIT 20", { wrap: false });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(seen).toEqual(["SELECT * FROM shop.crm.deals LIMIT 20"]);
  });
});
