import type { Database } from '../../core/db/Database.js';
import { buildSet } from '../../core/db/sql.js';

export interface Project {
  id: string;
  name: string;
  clientName: string;
  description: string;
  color: string;
  hourlyRate: number | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProjectSummary extends Project {
  trackedSeconds: number;
  subtaskCount: number;
  subtaskDone: number;
  taskCount: number;
}

export type ProjectInput = Pick<Project, 'name' | 'clientName' | 'description' | 'color' | 'hourlyRate'>;

const COLUMNS = {
  name: 'name',
  clientName: 'client_name',
  description: 'description',
  color: 'color',
  hourlyRate: 'hourly_rate',
};

const SELECT = `p.id, p.name, p.client_name AS "clientName", p.description, p.color,
  p.hourly_rate AS "hourlyRate", p.created_at AS "createdAt", p.updated_at AS "updatedAt"`;

export class ProjectRepository {
  constructor(private readonly db: Database) {}

  async listSummaries(userId: string): Promise<ProjectSummary[]> {
    return this.db.query<ProjectSummary>(
      `SELECT ${SELECT},
        COALESCE((SELECT SUM(EXTRACT(EPOCH FROM (COALESCE(e.ended_at, now()) - e.started_at)))
          FROM time_entries e JOIN subtasks st ON st.id = e.subtask_id JOIN tasks t ON t.id = st.task_id
          JOIN stages s ON s.id = t.stage_id WHERE s.project_id = p.id), 0)::float8 AS "trackedSeconds",
        (SELECT COUNT(*) FROM tasks t JOIN stages s ON s.id = t.stage_id WHERE s.project_id = p.id)::int AS "taskCount",
        (SELECT COUNT(*) FROM subtasks st JOIN tasks t ON t.id = st.task_id JOIN stages s ON s.id = t.stage_id
          WHERE s.project_id = p.id)::int AS "subtaskCount",
        (SELECT COUNT(*) FROM subtasks st JOIN tasks t ON t.id = st.task_id JOIN stages s ON s.id = t.stage_id
          WHERE s.project_id = p.id AND st.is_done)::int AS "subtaskDone"
       FROM projects p WHERE p.user_id = $1 ORDER BY p.updated_at DESC`,
      [userId],
    );
  }

  async findById(id: string): Promise<Project | null> {
    const [row] = await this.db.query<Project>(`SELECT ${SELECT} FROM projects p WHERE p.id = $1`, [id]);
    return row ?? null;
  }

  async create(userId: string, input: ProjectInput): Promise<Project> {
    const [row] = await this.db.query<Project>(
      `INSERT INTO projects AS p (user_id, name, client_name, description, color, hourly_rate)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${SELECT}`,
      [userId, input.name, input.clientName, input.description, input.color, input.hourlyRate],
    );
    return row!;
  }

  async update(id: string, patch: Partial<ProjectInput>): Promise<Project | null> {
    const set = buildSet(COLUMNS, patch);
    if (!set.sql) return this.findById(id);
    const [row] = await this.db.query<Project>(
      `UPDATE projects AS p SET ${set.sql}, updated_at = now() WHERE p.id = $${set.values.length + 1} RETURNING ${SELECT}`,
      [...set.values, id],
    );
    return row ?? null;
  }

  async touch(id: string): Promise<void> {
    await this.db.query('UPDATE projects SET updated_at = now() WHERE id = $1', [id]);
  }

  async delete(id: string): Promise<void> {
    await this.db.query('DELETE FROM projects WHERE id = $1', [id]);
  }
}
