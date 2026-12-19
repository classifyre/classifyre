import type {
  DataProductDto,
  DataProductOutputPortDto,
  DataProductVersionDto,
  DataProductVersionPortDto,
} from "@workspace/api-client";

/** Ports whose draft becomes the next version. */
export function changedPorts(
  product: Pick<DataProductDto, "outputPorts">,
): DataProductOutputPortDto[] {
  return product.outputPorts.filter(
    (port) => port.hasUnpublishedChanges && Boolean(port.draft?.sql.trim()),
  );
}

export function mainVersion(
  product: Pick<DataProductDto, "versions">,
): DataProductVersionDto | null {
  return product.versions.find((version) => version.state === "main") ?? null;
}

/** The version published right before this one; versions come newest first. */
export function versionBefore(
  versions: readonly DataProductVersionDto[],
  version: DataProductVersionDto,
): DataProductVersionDto | null {
  const index = versions.findIndex((one) => one.id === version.id);
  return index < 0 ? null : (versions[index + 1] ?? null);
}

export interface PortChange {
  kind: "added" | "changed" | "same";
  addedColumns: string[];
  removedColumns: string[];
}

/** What a version's port has that the version before did not, and the reverse. */
export function portChange(
  port: DataProductVersionPortDto,
  before: DataProductVersionDto | null,
): PortChange {
  const was = before?.ports.find(
    (one) => one.id === port.id || one.portName === port.portName,
  );
  if (!was) return { kind: "added", addedColumns: [], removedColumns: [] };
  const names = (one: DataProductVersionPortDto) =>
    one.columns.map((column) => column.name);
  const addedColumns = names(port).filter((name) => !names(was).includes(name));
  const removedColumns = names(was).filter(
    (name) => !names(port).includes(name),
  );
  // An older version without its SQL cannot be told apart by it.
  const sqlChanged =
    was.sql !== null && port.sql !== null && was.sql.trim() !== port.sql.trim();
  return {
    kind:
      addedColumns.length || removedColumns.length || sqlChanged
        ? "changed"
        : "same",
    addedColumns,
    removedColumns,
  };
}

/** Ports the version before had and this one does not. */
export function removedPorts(
  version: DataProductVersionDto,
  before: DataProductVersionDto | null,
): string[] {
  return (before?.ports ?? [])
    .filter((port) => !version.ports.some((one) => one.id === port.id))
    .map((port) => port.portName);
}
