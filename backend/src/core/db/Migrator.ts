import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Database } from './Database.js';

/** Applies numbered *.sql files from the migrations directory exactly once, in order. */
export class Migrator {
  private readonly dir: string;

  constructor(
    private readonly db: Database,
    dir?: string,
  ) {
    this.dir = dir ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../migrations');
  }

  async run(log: (msg: string) => void = () => {}): Promise<void> {
    await this.db.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
    const applied = new Set(
      (await this.db.query<{ name: string }>('SELECT name FROM schema_migrations')).map((r) => r.name),
    );
    const files = (await readdir(this.dir)).filter((f) => f.endsWith('.sql')).sort();

    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = await readFile(path.join(this.dir, file), 'utf8');
      await this.db.transaction(async (tx) => {
        // Serialize concurrent migrators (e.g. multiple replicas starting at once).
        await tx.query('SELECT pg_advisory_xact_lock(727274)');
        const again = await tx.query('SELECT 1 FROM schema_migrations WHERE name = $1', [file]);
        if (again.rowCount) return;
        await tx.query(sql);
        await tx.query('INSERT INTO schema_migrations(name) VALUES ($1)', [file]);
      });
      log(`migration applied: ${file}`);
    }
  }
}
