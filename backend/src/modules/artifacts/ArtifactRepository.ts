import type { Database } from '../../core/db/Database.js';
import { buildSet } from '../../core/db/sql.js';
import type { StoredFile } from './ArtifactFileStore.js';

export type ArtifactKind = 'doc' | 'note' | 'link' | 'other';

export interface ArtifactFileInfo {
  name: string;
  mime: string;
  size: number;
}

export interface Artifact {
  id: string;
  taskId: string;
  title: string;
  kind: ArtifactKind;
  content: string;
  /** Uploaded file (pdf, docx, …); `content` then holds notes about it. */
  file: ArtifactFileInfo | null;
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

type Row = Omit<Artifact, 'file'> & {
  filePath: string | null;
  fileName: string | null;
  fileMime: string | null;
  fileSize: string | null; // bigint comes back as a string
};

const A_SELECT = `id, task_id AS "taskId", title, kind, content, pos_x AS "posX", pos_y AS "posY",
  file_path AS "filePath", file_name AS "fileName", file_mime AS "fileMime", file_size AS "fileSize",
  created_at AS "createdAt", updated_at AS "updatedAt"`;
const L_SELECT = 'id, task_id AS "taskId", source_id AS "sourceId", target_id AS "targetId", label';

function toArtifact({ filePath, fileName, fileMime, fileSize, ...rest }: Row): Artifact {
  return {
    ...rest,
    file: filePath ? { name: fileName ?? 'file', mime: fileMime ?? 'application/octet-stream', size: Number(fileSize ?? 0) } : null,
  };
}

export class ArtifactRepository {
  constructor(private readonly db: Database) {}

  async listByTask(taskId: string): Promise<Artifact[]> {
    const rows = await this.db.query<Row>(`SELECT ${A_SELECT} FROM artifacts WHERE task_id = $1 ORDER BY created_at`, [taskId]);
    return rows.map(toArtifact);
  }

  async findById(id: string): Promise<Artifact | null> {
    const row = await this.findRow(id);
    return row ? toArtifact(row) : null;
  }

  /** Relative path of the artifact's file on disk, if it has one. */
  async filePath(id: string): Promise<string | null> {
    return (await this.findRow(id))?.filePath ?? null;
  }

  async allFilePaths(): Promise<Set<string>> {
    const rows = await this.db.query<{ p: string }>('SELECT file_path AS p FROM artifacts WHERE file_path IS NOT NULL');
    return new Set(rows.map((r) => r.p));
  }

  async create(taskId: string, input: ArtifactInput, file: StoredFile | null = null): Promise<Artifact> {
    const [row] = await this.db.query<Row>(
      `INSERT INTO artifacts (task_id, title, kind, content, pos_x, pos_y, file_path, file_name, file_mime, file_size)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING ${A_SELECT}`,
      [taskId, input.title, input.kind, input.content, input.posX, input.posY, file?.path ?? null, file?.name ?? null, file?.mime ?? null, file?.size ?? null],
    );
    return toArtifact(row!);
  }

  async update(id: string, patch: Partial<ArtifactInput>): Promise<Artifact | null> {
    const set = buildSet({ title: 'title', kind: 'kind', content: 'content', posX: 'pos_x', posY: 'pos_y' }, patch);
    if (!set.sql) return this.findById(id);
    // Moving a node on the graph should not bump "last edited".
    const touches = patch.title !== undefined || patch.content !== undefined || patch.kind !== undefined;
    const [row] = await this.db.query<Row>(
      `UPDATE artifacts SET ${set.sql}${touches ? ', updated_at = now()' : ''}
       WHERE id = $${set.values.length + 1} RETURNING ${A_SELECT}`,
      [...set.values, id],
    );
    return row ? toArtifact(row) : null;
  }

  async setFile(id: string, file: StoredFile): Promise<Artifact | null> {
    const [row] = await this.db.query<Row>(
      `UPDATE artifacts SET file_path = $1, file_name = $2, file_mime = $3, file_size = $4, updated_at = now()
       WHERE id = $5 RETURNING ${A_SELECT}`,
      [file.path, file.name, file.mime, file.size, id],
    );
    return row ? toArtifact(row) : null;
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

  private async findRow(id: string): Promise<Row | null> {
    const [row] = await this.db.query<Row>(`SELECT ${A_SELECT} FROM artifacts WHERE id = $1`, [id]);
    return row ?? null;
  }
}
