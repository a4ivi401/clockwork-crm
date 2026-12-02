import type { Database } from '../../core/db/Database.js';
import { buildSet } from '../../core/db/sql.js';

export interface Stage {
  id: string;
  projectId: string;
  name: string;
  position: number;
}

const SELECT = 'id, project_id AS "projectId", name, position';

export class StageRepository {
  constructor(private readonly db: Database) {}

  listByProject(projectId: string): Promise<Stage[]> {
    return this.db.query<Stage>(
      `SELECT ${SELECT} FROM stages WHERE project_id = $1 ORDER BY position, created_at`,
      [projectId],
    );
  }

  async findById(id: string): Promise<Stage | null> {
    const [row] = await this.db.query<Stage>(`SELECT ${SELECT} FROM stages WHERE id = $1`, [id]);
    return row ?? null;
  }

  async create(projectId: string, name: string): Promise<Stage> {
    const [row] = await this.db.query<Stage>(
      `INSERT INTO stages (project_id, name, position)
       VALUES ($1, $2, COALESCE((SELECT MAX(position) + 1 FROM stages WHERE project_id = $1), 0))
       RETURNING ${SELECT}`,
      [projectId, name],
    );
    return row!;
  }

  async update(id: string, patch: Partial<Pick<Stage, 'name' | 'position'>>): Promise<Stage | null> {
    const set = buildSet({ name: 'name', position: 'position' }, patch);
    if (!set.sql) return this.findById(id);
    const [row] = await this.db.query<Stage>(
      `UPDATE stages SET ${set.sql} WHERE id = $${set.values.length + 1} RETURNING ${SELECT}`,
      [...set.values, id],
    );
    return row ?? null;
  }

  async delete(id: string): Promise<void> {
    await this.db.query('DELETE FROM stages WHERE id = $1', [id]);
  }
}
