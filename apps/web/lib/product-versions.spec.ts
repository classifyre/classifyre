import type {
  DataProductVersionDto,
  DataProductVersionPortDto,
} from "@workspace/api-client";
import {
  changedPorts,
  portChange,
  removedPorts,
  versionBefore,
} from "./product-versions";

const port = (
  id: string,
  columns: string[],
  sql: string | null = "SELECT 1",
) =>
  ({
    id,
    portName: id,
    sql,
    columns: columns.map((name) => ({ name, type: "TEXT" })),
  }) as DataProductVersionPortDto;
const version = (id: string, ports: DataProductVersionPortDto[]) =>
  ({ id, ports }) as DataProductVersionDto;

describe("product versions", () => {
  it("tells what a version changed", () => {
    const old = version("v1", [port("main", ["id", "mail"]), port("gone", [])]);
    const now = version("v2", [port("main", ["id", "city"]), port("new", [])]);
    expect(portChange(now.ports[0]!, old)).toEqual({
      kind: "changed",
      addedColumns: ["city"],
      removedColumns: ["mail"],
    });
    expect(portChange(now.ports[1]!, old).kind).toBe("added");
    expect(portChange(old.ports[0]!, old).kind).toBe("same");
    expect(removedPorts(now, old)).toEqual(["gone"]);
  });

  it("does not guess when the older SQL was not kept", () => {
    const old = version("v1", [port("main", ["id"], null)]);
    expect(portChange(port("main", ["id"], "SELECT 2"), old).kind).toBe("same");
  });

  it("finds the version before, newest first", () => {
    const [a, b] = [version("v2", []), version("v1", [])];
    expect(versionBefore([a, b], a)).toBe(b);
    expect(versionBefore([a, b], b)).toBeNull();
  });

  it("counts only drafts that say something", () => {
    const outputPorts = [
      { id: "1", hasUnpublishedChanges: true, draft: { sql: "SELECT 1" } },
      { id: "2", hasUnpublishedChanges: true, draft: { sql: " " } },
      { id: "3", hasUnpublishedChanges: true, draft: null },
      { id: "4", hasUnpublishedChanges: false, draft: { sql: "SELECT 1" } },
    ] as never;
    expect(changedPorts({ outputPorts }).map((p) => p.id)).toEqual(["1"]);
  });
});
