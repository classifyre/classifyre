// A PostgreSQL (PGlite, in this process) for unit tests that need real SQL.
// Jest runs specs in a VM that refuses PGlite's dynamic imports, so a spec
// forks this script and sends it queries over IPC; see pglite-pool.ts.
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();

process.on('message', async ({ id, sql, params, exec }) => {
  try {
    if (exec) {
      await db.exec(sql);
      process.send({ id, rows: [], rowCount: 0 });
      return;
    }
    const result = await db.query(sql, params ?? []);
    process.send({ id, rows: result.rows, rowCount: result.affectedRows ?? 0 });
  } catch (error) {
    process.send({ id, error: String(error?.message ?? error) });
  }
});

process.on('disconnect', () => {
  void db.close().finally(() => process.exit(0));
});
