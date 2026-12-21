import type { DataProductDto, GrantDto } from "@workspace/api-client";
import { portOnlyGrants } from "./data-product-grants";

const grant = (over: Partial<GrantDto>): GrantDto =>
  ({
    id: "g",
    subjectId: "finance",
    roleKey: "data-reader",
    scopeType: "asset",
    scopeId: "ws/asset-main",
    inherited: false,
    ...over,
  }) as GrantDto;

const product = {
  outputPorts: [
    { portName: "main", backingAssetId: "asset-main" },
    { portName: "draft", backingAssetId: null },
  ],
  grants: [{ group: { id: "finance" }, role: "data-reader" }],
} as unknown as DataProductDto;

const ids = (grants: GrantDto[]) =>
  portOnlyGrants(grants, product).map((one) => one.grant.id);

describe("portOnlyGrants", () => {
  it("leaves out what the product itself gave", () => {
    expect(ids([grant({ id: "compiled" })])).toEqual([]);
  });

  it("finds another group, and another role of the same group", () => {
    expect(
      ids([
        grant({ id: "other-group", subjectId: "sales" }),
        grant({ id: "in-clear", roleKey: "data-reader-unmasked" }),
      ]),
    ).toEqual(["other-group", "in-clear"]);
  });

  it("ignores other tables, wider scopes, other roles and inherited grants", () => {
    const sales = { subjectId: "sales" };
    expect(
      ids([
        grant({ ...sales, scopeId: "ws/another-table" }),
        grant({ ...sales, scopeType: "workspace", scopeId: "ws" } as never),
        grant({ ...sales, roleKey: "viewer" }),
        grant({ ...sales, inherited: true }),
      ]),
    ).toEqual([]);
  });
});
