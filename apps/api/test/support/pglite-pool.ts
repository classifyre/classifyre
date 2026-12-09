import { fork, type ChildProcess } from 'node:child_process';
import * as path from 'node:path';

/**
 * Just the part of a `pg` Pool that raw-SQL stores use, answered by a real
 * PostgreSQL (PGlite) in a child process. For specs whose behaviour lives in
 * the SQL: a fake pool would only test itself.
 */
export class PgLitePool {
  private readonly child: ChildProcess;
  private next = 0;
  private readonly waiting = new Map<
    number,
    { resolve: (value: QueryResult) => void; reject: (error: Error) => void }
  >();

  constructor() {
    this.child = fork(path.join(__dirname, 'pglite-host.mjs'), [], {
      serialization: 'advanced',
      stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    });
    this.child.on('message', (message: Reply) => {
      const pending = this.waiting.get(message.id);
      if (!pending) return;
      this.waiting.delete(message.id);
      if (message.error) pending.reject(new Error(message.error));
      else pending.resolve({ rows: message.rows, rowCount: message.rowCount });
    });
  }

  query<R = Record<string, any>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<QueryResult<R>> {
    return this.send(sql, params, false) as Promise<QueryResult<R>>;
  }

  /** Several statements at once (DDL, fixtures); no parameters. */
  async exec(sql: string): Promise<void> {
    await this.send(sql, [], true);
  }

  async end(): Promise<void> {
    this.child.disconnect();
    await new Promise((resolve) => this.child.once('exit', resolve));
  }

  private send(sql: string, params: unknown[], exec: boolean) {
    const id = this.next++;
    return new Promise<QueryResult>((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.child.send({ id, sql, params, exec });
    });
  }
}

interface QueryResult<R = Record<string, any>> {
  rows: R[];
  rowCount: number;
}

interface Reply extends QueryResult {
  id: number;
  error?: string;
}
