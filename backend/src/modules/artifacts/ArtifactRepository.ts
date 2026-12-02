import type { Database } from '../../core/db/Database.js';
import { buildSet } from '../../core/db/sql.js';

export type ArtifactKind = 'doc' | 'note' | 'link' | 'other';

export interface Artifact {
  id: string;
  taskId: string;
  title: string;
  kind: ArtifactKind;
  content: string;
  posX: number;
  posY: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface ArtifactLink {
  id: string;
  taskId: string;
  sourceId: string;
  targetId: string;
  label: string;
}

export type ArtifactInput = Pick<Artifact, 'title' | 'kind' | 'content' | 'posX' | 'posY'>;

const A_SELECT = `id, task_id AS "taskId", title, kind, content, pos_x AS "posX", pos_y AS "posY",
  created_at AS "createdAt", updated_at AS "updatedAt"`;
const L_SELECT = 'id, task_id AS "taskId", source_id AS "sourceId", target_id AS "targetId", label';

export class ArtifactRepository {
  constructor(private readonly db: Database) {}

  listByTask(taskId: string): Promise<Artifact[]> {
    return this.db.query<Artifact>(`SELECT ${A_SELECT} FROM artifacts WHERE task_id = $1 ORDER BY created_at`, [taskId]);
  }

  async findById(id: string): Promise<Artifact | null> {
    const [row] = await this.db.query<Artifact>(`SELECT ${A_SELECT} FROM artifacts WHERE id = $1`, [id]);
    return row ?? null;
  }

  async create(taskId: string, input: ArtifactInput): Promise<Artifact> {
    const [row] = await this.db.query<Artifact>(
      `INSERT INTO artifacts (task_id, title, kind, content, pos_x, pos_y)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${A_SELECT}`,
      [taskId, input.title, input.kind, input.content, input.posX, input.posY],
    );
    return row!;
  }

  async update(id: string, patch: Partial<ArtifactInput>): Promise<Artifact | null> {
    const set = buildSet({ title: 'title', kind: 'kind', content: 'content', posX: 'pos_x', posY: 'pos_y' }, patch);
    if (!set.sql) return this.findById(id);
    // Moving a node on the graph should not bump "last edited".
    const touches = patch.title !== undefined || patch.content !== undefined || patch.kind !== undefined;
    const [row] = await this.db.query<Artifact>(
      `UPDATE artifacts SET ${set.sql}${touches ? ', updated_at = now()' : ''}
       WHERE id = $${set.values.length + 1} RETURNING ${A_SELECT}`,
      [...set.values, id],
    );
    return row ?? null;
  }

  async delete(id: string): Promise<void> {
    await this.db.query('DELETE FROM artifacts WHERE id = $1', [id]);
  }

  listLinks(taskId: string): Promise<ArtifactLink[]> {
    return this.db.query<ArtifactLink>(`SELECT ${L_SELECT} FROM artifact_links WHERE task_id = $1`, [taskId]);
  }

  async createLink(taskId: string, sourceId: string, targetId: string, label: string): Promise<ArtifactLink> {
    const [row] = await this.db.query<ArtifactLink>(
      `INSERT INTO artifact_links (task_id, source_id, target_id, label) VALUES ($1, $2, $3, $4)
       ON CONFLICT (source_id, target_id) DO UPDATE SET label = EXCLUDED.label
       RETURNING ${L_SELECT}`,
      [taskId, sourceId, targetId, label],
    );
    return row!;
  }

  async deleteLink(id: string): Promise<void> {
    await this.db.query('DELETE FROM artifact_links WHERE id = $1', [id]);
  }
}
