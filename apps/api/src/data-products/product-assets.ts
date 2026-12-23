import { Prisma } from '@prisma/client';

/**
 * Which assets a Data Product is made of, as `(asset_id, ref_id)` rows: the
 * tables it reads, the ones other products publish that it reads, the tables
 * it publishes, and the scanned table behind an externally built port. Retired
 * products are left out.
 */
export const PRODUCT_ASSETS_SQL = Prisma.sql`(
  SELECT x.asset_id, x.product_id AS ref_id FROM (
    SELECT i.source_asset_id AS asset_id, i.data_product_id AS product_id
    FROM data_product_input_ports i
    UNION
    SELECT u.backing_asset_id, i.data_product_id
    FROM data_product_input_ports i
    JOIN data_product_output_ports u ON u.id = i.upstream_output_port_id
    UNION
    SELECT p.backing_asset_id, p.data_product_id FROM data_product_output_ports p
    UNION
    SELECT p.target_asset_id, p.data_product_id FROM data_product_output_ports p
  ) x
  JOIN data_products d ON d.id = x.product_id AND d.lifecycle_status <> 'retired'
  WHERE x.asset_id IS NOT NULL
)`;

/** Condition on `assets a`: part of one of these products, by slug. */
export function productAssetSql(slugs: string[]): Prisma.Sql {
  return Prisma.sql`a.id IN (
    SELECT pa.asset_id FROM ${PRODUCT_ASSETS_SQL} pa
    JOIN data_products d ON d.id = pa.ref_id
    WHERE d.slug = ANY(${slugs}::text[]))`;
}

/** The same assets by id, for the asset list's Prisma filter. */
export async function productAssetIds(
  prisma: { $queryRaw: <T>(sql: Prisma.Sql) => Promise<T> },
  slugs: string[],
): Promise<string[]> {
  const rows = await prisma.$queryRaw<Array<{ id: string }>>(
    Prisma.sql`SELECT a.id FROM assets a WHERE ${productAssetSql(slugs)}`,
  );
  return rows.map((row) => row.id);
}
