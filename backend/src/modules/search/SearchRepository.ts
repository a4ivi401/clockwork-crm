import type { Database } from '../../core/db/Database.js';

export interface SubtaskHit {
  id: string;
  title: string;
  isDone: boolean;
  taskId: string;
  taskTitle: string;
  stageName: string;
  projectId: string;
  projectName: string;
  projectColor: string;
  trackedSeconds: number;
}

export interface ProjectHit {
  id: string;
  name: string;
  clientName: string;
  color: string;
}

export interface ArtifactHit {
  id: string;
  title: string;
  taskId: string;
  taskTitle: string;
  projectName: string;
}

const escapeLike = (q: string) => q.replace(/[\\%_]/g, (c) => `\\${c}`);

export class SearchRepository {
  constructor(private readonly db: Database) {}

  /** Matching subtasks; with an empty query — the most recently tracked ones, then the newest. */
  subtasks(userId: string, q: string, limit: number): Promise<SubtaskHit[]> {
    const pattern = `%${escapeLike(q)}%`;
    return this.db.query<SubtaskHit>(
      `SELECT st.id, st.title, st.is_done AS "isDone", t.id AS "taskId", t.title AS "taskTitle", s.name AS "stageName",
              p.id AS "projectId", p.name AS "projectName", p.color AS "projectColor",
              COALESCE(agg.seconds, 0)::float8 AS "trackedSeconds"
       FROM subtasks st
       JOIN tasks t ON t.id = st.task_id JOIN stages s ON s.id = t.stage_id JOIN projects p ON p.id = s.project_id
       LEFT JOIN LATERAL (
         SELECT SUM(EXTRACT(EPOCH FROM (COALESCE(e.ended_at, now()) - e.started_at))) AS seconds,
                MAX(e.started_at) AS last_at
         FROM time_entries e WHERE e.subtask_id = st.id) agg ON true
       WHERE p.user_id = $1
         AND ($2 = '' OR st.title ILIKE $3 OR t.title ILIKE $3 OR p.name ILIKE $3)
       ORDER BY st.is_done, agg.last_at DESC NULLS LAST, st.created_at DESC
       LIMIT $4`,
      [userId, q, pattern, limit],
    );
  }

  projects(userId: string, q: string, limit: number): Promise<ProjectHit[]> {
    return this.db.query<ProjectHit>(
      `SELECT id, name, client_name AS "clientName", color FROM projects
       WHERE user_id = $1 AND (name ILIKE $2 OR client_name ILIKE $2) ORDER BY updated_at DESC LIMIT $3`,
      [userId, `%${escapeLike(q)}%`, limit],
    );
  }

  artifacts(userId: string, q: string, limit: number): Promise<ArtifactHit[]> {
    return this.db.query<ArtifactHit>(
      `SELECT a.id, a.title, t.id AS "taskId", t.title AS "taskTitle", p.name AS "projectName"
       FROM artifacts a JOIN tasks t ON t.id = a.task_id JOIN stages s ON s.id = t.stage_id
       JOIN projects p ON p.id = s.project_id
       WHERE p.user_id = $1 AND (a.title ILIKE $2 OR a.file_name ILIKE $2) ORDER BY a.updated_at DESC LIMIT $3`,
      [userId, `%${escapeLike(q)}%`, limit],
    );
  }
}
