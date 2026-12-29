/// <reference types="node" />
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

/**
 * Lightweight Cloudflare D1Database adapter backed by Node's built-in in-memory
 * SQLite engine (`node:sqlite`). Enforces real SQLite constraints (FOREIGN KEY,
 * UNIQUE, CHECK) so API tests exercise actual SQL queries rather than mocks.
 */
export function createInMemoryD1(): D1Database {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");

  class LocalPreparedStatement {
    private params: SQLInputValue[] = [];
    constructor(private readonly sql: string) {}

    bind(...values: unknown[]) {
      const next = new LocalPreparedStatement(this.sql);
      next.params = values.map((v) => (v === undefined ? null : (v as SQLInputValue)));
      return next;
    }

    async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
      const stmt = sqlite.prepare(this.sql);
      const row = stmt.get(...this.params) as Record<string, unknown> | undefined;
      if (!row) return null;
      if (colName) return (row[colName] as T) ?? null;
      return { ...row } as T;
    }

    async all<T = Record<string, unknown>>() {
      const stmt = sqlite.prepare(this.sql);
      const rows = stmt.all(...this.params) as Array<Record<string, unknown>>;
      return {
        results: rows.map((r) => ({ ...r }) as T),
        success: true,
        meta: { changes: 0, duration: 0, last_row_id: 0, rows_read: rows.length, rows_written: 0, size_after: 0, changed_db: false },
      };
    }

    async run() {
      const stmt = sqlite.prepare(this.sql);
      const info = stmt.run(...this.params);
      return {
        results: [],
        success: true,
        meta: {
          changes: Number(info.changes ?? 0),
          duration: 0,
          last_row_id: Number(info.lastInsertRowid ?? 0),
          rows_read: 0,
          rows_written: Number(info.changes ?? 0),
          size_after: 0,
          changed_db: Number(info.changes ?? 0) > 0,
        },
      };
    }
  }

  const db = {
    prepare(query: string) {
      return new LocalPreparedStatement(query);
    },
    async batch(statements: LocalPreparedStatement[]) {
      const results = [];
      sqlite.exec("BEGIN");
      try {
        for (const s of statements) {
          results.push(await s.run());
        }
        sqlite.exec("COMMIT");
      } catch (err) {
        sqlite.exec("ROLLBACK");
        throw err;
      }
      return results;
    },
    async exec(query: string) {
      sqlite.exec(query);
      return { count: 1, duration: 0 };
    },
  };

  return db as unknown as D1Database;
}
