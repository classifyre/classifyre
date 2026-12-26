import { RESULT_SCHEMA } from '@workspace/schemas/storage-sources';
import { createHash, randomUUID } from 'crypto';
import type { Readable } from 'stream';
import { StorageProblem, UploadRefused } from './storage-errors';

/**
 * Everything Classifyre writes into a database lies in this schema, and scans
 * and queries of the source leave it out
 * (packages/schemas/src/schemas/internal_database_schemas.json): results must
 * not come back as tables of the source, for all who see it and without the
 * rules on them.
 */
export { RESULT_SCHEMA };

/** A column of a result, with its Arrow type as the job names it. */
export interface ResultColumn {
  name: string;
  type: string;
}

/** What a table's rows are sent as. */
export type RowFormat = 'csv' | 'parquet';

/** Where a table is, for whoever reads it with the source's connection. */
export interface TablePlace {
  database: string;
  schema: string;
  table: string;
}

/** Runs one statement; its rows by column name. */
export type RunSql = (
  sql: string,
) => Promise<Record<string, string | boolean | null>[]>;

const MARK = 'classifyre:';
const EXPLAINED =
  'A result of a workflow in Classifyre, which replaces and deletes it.';
const EMPTY = 'Classifyre is writing it.';
const FULL = 'Classifyre wrote it and has not checked it yet.';

/**
 * Results of workflows as tables of a database (docs/prd/WF-workflows.md §5a).
 *
 * The result store names what it keeps by keys, `<workspace>/<workflow>/<run>/…`,
 * and deletes by their beginning. A table's name says neither, so its key is
 * the first line of its comment, and the name is a hash of the key. Jobs hold
 * no key to the database: they send their rows to the API
 * ({@link open}, {@link receive}), which writes them.
 */
export abstract class ResultTables {
  abstract readonly format: RowFormat;

  constructor(protected readonly database: string) {}

  /** One connection for some statements, closed afterwards. */
  protected abstract session<T>(work: (run: RunSql) => Promise<T>): Promise<T>;
  protected abstract ident(name: string): string;
  protected abstract literal(value: string): string;
  /** `name`, `is_view` and `comment` of all in the schema marked `where`. */
  protected abstract listing(where: string): string;
  /** The column of {@link listing} a comment is in. */
  protected abstract readonly commentSql: string;
  /**
   * Makes room for rows: the schema, and what else they need. Whatever an
   * earlier try left under this name goes.
   */
  protected abstract create(
    run: RunSql,
    table: string,
    comment: string,
    columns: readonly ResultColumn[],
  ): Promise<void>;
  /** All rows and the new comment, in one go: never half a table. */
  protected abstract fill(
    table: string,
    comment: string,
    rows: Readable,
  ): Promise<void>;
  /** Refuses columns the database would, before anything is sent. */
  protected abstract assertColumns(columns: readonly ResultColumn[]): void;
  /** What a statement failed with, in plain words. */
  abstract problem(error: unknown): string;

  protected name(key: string): string {
    return `r_${createHash('sha256').update(key).digest('hex').slice(0, 40)}`;
  }

  protected path(table: string): string {
    return `${this.ident(RESULT_SCHEMA)}.${this.ident(table)}`;
  }

  protected comment(key: string, text: string): string {
    return `${MARK}${key}\n${text}`;
  }

  place(key: string): TablePlace {
    return {
      database: this.database,
      schema: RESULT_SCHEMA,
      table: this.name(key),
    };
  }

  /** Before a job sends rows: tells it how, and takes only these columns. */
  async open(
    key: string,
    columns: readonly ResultColumn[],
  ): Promise<{ rows: RowFormat }> {
    this.assertColumns(columns);
    await this.refusing(() =>
      this.session((run) =>
        this.create(run, this.name(key), this.comment(key, EMPTY), columns),
      ),
    );
    return { rows: this.format };
  }

  /** Writes a job's rows where no reader looks; again replaces them. */
  async receive(key: string, rows: Readable): Promise<void> {
    await this.refusing(() =>
      this.fill(this.name(key), this.comment(key, FULL), rows),
    );
  }

  /** The author hears what the database said, and no one tries for minutes. */
  private async refusing(work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      throw error instanceof UploadRefused
        ? error
        : new UploadRefused(this.problem(error));
    }
  }

  /** Gives a received table the name readers are sent to. */
  async accept(from: string, to: string): Promise<void> {
    await this.session(async (run) => {
      const [there] = await run(
        this.listing(
          `${this.commentSql} = ${this.literal(this.comment(from, FULL))}`,
        ),
      );
      if (!there) {
        throw new UploadRefused('The rows never arrived in the database.');
      }
      await run(
        `ALTER TABLE ${this.path(this.name(from))} RENAME TO ${this.renamed(this.name(to))}`,
      );
      await run(
        `COMMENT ON TABLE ${this.path(this.name(to))} IS ${this.literal(this.comment(to, EXPLAINED))}`,
      );
    });
  }

  /** What follows `RENAME TO`: some want the schema again. */
  protected renamed(table: string): string {
    return this.ident(table);
  }

  async delete(key: string): Promise<void> {
    await this.session((run) =>
      run(`DROP TABLE IF EXISTS ${this.path(this.name(key))}`),
    );
  }

  /** Drops all whose key lies under `prefix`, views before their tables. */
  async deletePrefix(prefix: string): Promise<void> {
    const mark = `${MARK}${prefix.replace(/\/+$/, '')}/`;
    await this.session(async (run) => {
      const found = await run(
        this.listing(
          `left(${this.commentSql}, ${mark.length}) = ${this.literal(mark)}`,
        ),
      );
      for (const views of [true, false]) {
        for (const { name, is_view } of found) {
          // Some drivers answer in text.
          if ((String(is_view) === 'true') !== views) continue;
          await run(
            `DROP ${views ? 'VIEW' : 'TABLE'} IF EXISTS ${this.path(String(name))}`,
          );
        }
      }
    });
  }

  /**
   * A view of a stable name on each published result, for people who read the
   * database itself. Its comment names the run, so it goes with it when the
   * workflow no longer builds that output.
   */
  async show(views: readonly { name: string; key: string }[]): Promise<void> {
    await this.session(async (run) => {
      for (const { name, key } of views) {
        const view = this.path(name);
        const query = `SELECT * FROM ${this.path(this.name(key))}`;
        const comment = this.comment(key, EXPLAINED);
        await run(`CREATE OR REPLACE VIEW ${view} AS ${query}`).catch(
          async () => {
            // Its columns changed. Another view on it keeps the old one,
            // rather than being dropped along.
            await run(`DROP VIEW IF EXISTS ${view}`);
            await run(`CREATE VIEW ${view} AS ${query}`);
          },
        );
        await run(this.viewComment(view, comment));
      }
    });
  }

  protected viewComment(view: string, comment: string): string {
    return `COMMENT ON VIEW ${view} IS ${this.literal(comment)}`;
  }

  /** One row as a job would send it: `ok` in the column `note`. */
  protected abstract probe(): Readable;

  /**
   * Creates, fills, renames, reads and drops a small table, as keeping a
   * result does. Throws {@link StorageProblem} when one of it fails. `read`
   * has the table while it is there, to read it another way.
   */
  async check(read?: (place: TablePlace) => Promise<void>): Promise<void> {
    const folder = `check/${randomUUID()}`;
    const to = `${folder}/out`;
    try {
      await this.open(`${folder}/in`, [{ name: 'note', type: 'string' }]);
      await this.receive(`${folder}/in`, this.probe());
      await this.accept(`${folder}/in`, to);
      await this.show([
        { name: `check_${this.name(to).slice(2, 12)}`, key: to },
      ]);
      const rows = await this.session((run) =>
        run(`SELECT note FROM ${this.path(this.name(to))}`),
      );
      if (rows.length !== 1 || rows[0].note !== 'ok') {
        throw new StorageProblem('A table reads differently than written.');
      }
      await read?.(this.place(to));
      await this.deletePrefix(folder);
    } catch (error) {
      await this.deletePrefix(folder).catch(() => undefined);
      throw new StorageProblem(
        error instanceof StorageProblem || error instanceof UploadRefused
          ? error.message
          : this.problem(error),
      );
    }
  }
}

/**
 * The view people find a published result under: the output's name, and what
 * tells it from the same output of another workflow.
 */
export function resultViewName(output: string, workflowId: string): string {
  const base = output.toLowerCase().replace(/[^a-z0-9_]+/g, '_');
  const tail = createHash('sha256').update(workflowId).digest('hex');
  return `${base.slice(0, 50)}_${tail.slice(0, 6)}`;
}
