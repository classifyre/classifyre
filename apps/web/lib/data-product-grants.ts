import type { DataProductDto, GrantDto } from "@workspace/api-client";
import { DATA_ROLE_KEYS } from "./column-access";

export interface PortGrant {
  grant: GrantDto;
  port: DataProductDto["outputPorts"][number];
}

/**
 * Data access given on one port's own asset rather than on the product, such
 * as from before ports moved into it. A grant the product made on its ports
 * has the same group and role as the product's own and is not repeated.
 */
export function portOnlyGrants(
  grants: readonly GrantDto[],
  product: Pick<DataProductDto, "outputPorts" | "grants">,
): PortGrant[] {
  const portByAsset = new Map(
    product.outputPorts.flatMap((port) =>
      port.backingAssetId ? [[port.backingAssetId, port] as const] : [],
    ),
  );
  const onProduct = new Set(
    product.grants.map((grant) => `${grant.group.id}|${grant.role}`),
  );
  return grants.flatMap((grant) => {
    if (
      grant.inherited ||
      grant.scopeType !== "asset" ||
      !DATA_ROLE_KEYS.includes(grant.roleKey) ||
      onProduct.has(`${grant.subjectId}|${grant.roleKey}`)
    ) {
      return [];
    }
    // `<workspace id>/<asset id>`
    const port = portByAsset.get(grant.scopeId.split("/").pop() ?? "");
    return port ? [{ grant, port }] : [];
  });
}
