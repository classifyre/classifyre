import type { ReactNode } from "react";

/** A comparison table. On a phone each row is a block with named answers. */
export function SpecTable({
  columns,
  rows,
}: {
  columns: readonly string[];
  rows: readonly { aspect: string; cells: readonly ReactNode[] }[];
}) {
  return (
    <table className="tp-table" role="table">
      <thead role="rowgroup">
        <tr role="row">
          {columns.map((column) => (
            <th key={column} scope="col" role="columnheader">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup">
        {rows.map((row) => (
          <tr key={row.aspect} role="row">
            <th scope="row" role="rowheader">
              {row.aspect}
            </th>
            {row.cells.map((cell, index) => (
              <td
                key={columns[index + 1]}
                role="cell"
                data-label={columns[index + 1]}
              >
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
