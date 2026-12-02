import { NotFoundError, type NotFoundKey } from '../errors/AppError.js';
import type { Database } from './Database.js';

type Resource = 'project' | 'stage' | 'task' | 'subtask' | 'artifact' | 'artifactLink' | 'timeEntry';

const OWNERSHIP_SQL: Record<Resource, string> = {
  project: 'SELECT 1 FROM projects p WHERE p.id = $1 AND p.user_id = $2',
  stage: `SELECT 1 FROM stages s JOIN projects p ON p.id = s.project_id
          WHERE s.id = $1 AND p.user_id = $2`,
  task: `SELECT 1 FROM tasks t JOIN stages s ON s.id = t.stage_id JOIN projects p ON p.id = s.project_id
         WHERE t.id = $1 AND p.user_id = $2`,
  subtask: `SELECT 1 FROM subtasks st JOIN tasks t ON t.id = st.task_id JOIN stages s ON s.id = t.stage_id
            JOIN projects p ON p.id = s.project_id WHERE st.id = $1 AND p.user_id = $2`,
  artifact: `SELECT 1 FROM artifacts a JOIN tasks t ON t.id = a.task_id JOIN stages s ON s.id = t.stage_id
             JOIN projects p ON p.id = s.project_id WHERE a.id = $1 AND p.user_id = $2`,
  artifactLink: `SELECT 1 FROM artifact_links l JOIN tasks t ON t.id = l.task_id JOIN stages s ON s.id = t.stage_id
                 JOIN projects p ON p.id = s.project_id WHERE l.id = $1 AND p.user_id = $2`,
  timeEntry: 'SELECT 1 FROM time_entries e WHERE e.id = $1 AND e.user_id = $2',
};

const LABELS: Record<Resource, NotFoundKey> = {
  project: 'notFound.project',
  stage: 'notFound.stage',
  task: 'notFound.task',
  subtask: 'notFound.subtask',
  artifact: 'notFound.artifact',
  artifactLink: 'notFound.artifactLink',
  timeEntry: 'notFound.timeEntry',
};

/**
 * Verifies that a resource belongs to the current user.
 * Responds 404 (not 403) so that foreign ids are indistinguishable from missing ones.
 */
export class AccessGuard {
  constructor(private readonly db: Database) {}

  async assert(resource: Resource, id: string, userId: string): Promise<void> {
    const rows = await this.db.query(OWNERSHIP_SQL[resource], [id, userId]);
    if (rows.length === 0) throw new NotFoundError(LABELS[resource]);
  }
}
