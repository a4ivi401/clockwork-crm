import type { Database } from '../../core/db/Database.js';
import { buildSet } from '../../core/db/sql.js';

export interface Task {
  id: string;
  stageId: string;
  title: string;
  description: string;
  isDone: boolean;
  position: number;
}

export interface Subtask {
  id: string;
  taskId: string;
  title: string;
  isDone: boolean;
  position: number;
  /** Closed + running time, in seconds. */
  trackedSeconds: number;
}

const TASK_SELECT = 't.id, t.stage_id AS "stageId", t.title, t.description, t.is_done AS "isDone", t.position';
const SUBTASK_SELECT = `st.id, st.task_id AS "taskId", st.title, st.is_done AS "isDone", st.position,
  COALESCE((SELECT SUM(EXTRACT(EPOCH FROM (COALESCE(e.ended_at, now()) - e.started_at)))
    FROM time_entries e WHERE e.subtask_id = st.id), 0)::float8 AS "trackedSeconds"`;

export class TaskRepository {
  constructor(private readonly db: Database) {}

  // ---- tasks ----

  listByProject(projectId: string): Promise<Task[]> {
    return this.db.query<Task>(
      `SELECT ${TASK_SELECT} FROM tasks t JOIN stages s ON s.id = t.stage_id
       WHERE s.project_id = $1 ORDER BY t.position, t.created_at`,
      [projectId],
    );
  }

  async findById(id: string): Promise<Task | null> {
    const [row] = await this.db.query<Task>(`SELECT ${TASK_SELECT} FROM tasks t WHERE t.id = $1`, [id]);
    return row ?? null;
  }

  async projectIdOf(taskId: string): Promise<string> {
    const [row] = await this.db.query<{ projectId: string }>(
      'SELECT s.project_id AS "projectId" FROM tasks t JOIN stages s ON s.id = t.stage_id WHERE t.id = $1',
      [taskId],
    );
    return row!.projectId;
  }

  async create(stageId: string, input: { title: string; description: string }): Promise<Task> {
    const [row] = await this.db.query<Task>(
      `INSERT INTO tasks AS t (stage_id, title, description, position)
       VALUES ($1, $2, $3, COALESCE((SELECT MAX(position) + 1 FROM tasks WHERE stage_id = $1), 0))
       RETURNING ${TASK_SELECT}`,
      [stageId, input.title, input.description],
    );
    return row!;
  }

  async update(
    id: string,
    patch: Partial<Pick<Task, 'title' | 'description' | 'isDone' | 'position' | 'stageId'>>,
  ): Promise<Task | null> {
    const set = buildSet(
      { title: 'title', description: 'description', isDone: 'is_done', position: 'position', stageId: 'stage_id' },
      patch,
    );
    if (!set.sql) return this.findById(id);
    const [row] = await this.db.query<Task>(
      `UPDATE tasks AS t SET ${set.sql}, updated_at = now() WHERE t.id = $${set.values.length + 1} RETURNING ${TASK_SELECT}`,
      [...set.values, id],
    );
    return row ?? null;
  }

  async delete(id: string): Promise<void> {
    await this.db.query('DELETE FROM tasks WHERE id = $1', [id]);
  }

  // ---- subtasks ----

  listSubtasksByProject(projectId: string): Promise<Subtask[]> {
    return this.db.query<Subtask>(
      `SELECT ${SUBTASK_SELECT} FROM subtasks st JOIN tasks t ON t.id = st.task_id JOIN stages s ON s.id = t.stage_id
       WHERE s.project_id = $1 ORDER BY st.position, st.created_at`,
      [projectId],
    );
  }

  listSubtasks(taskId: string): Promise<Subtask[]> {
    return this.db.query<Subtask>(
      `SELECT ${SUBTASK_SELECT} FROM subtasks st WHERE st.task_id = $1 ORDER BY st.position, st.created_at`,
      [taskId],
    );
  }

  async findSubtask(id: string): Promise<Subtask | null> {
    const [row] = await this.db.query<Subtask>(`SELECT ${SUBTASK_SELECT} FROM subtasks st WHERE st.id = $1`, [id]);
    return row ?? null;
  }

  async createSubtask(taskId: string, title: string): Promise<Subtask> {
    const [row] = await this.db.query<{ id: string }>(
      `INSERT INTO subtasks (task_id, title, position)
       VALUES ($1, $2, COALESCE((SELECT MAX(position) + 1 FROM subtasks WHERE task_id = $1), 0)) RETURNING id`,
      [taskId, title],
    );
    return (await this.findSubtask(row!.id))!;
  }

  async updateSubtask(
    id: string,
    patch: Partial<Pick<Subtask, 'title' | 'isDone' | 'position' | 'taskId'>>,
  ): Promise<Subtask | null> {
    const set = buildSet({ title: 'title', isDone: 'is_done', position: 'position', taskId: 'task_id' }, patch);
    if (set.sql) {
      await this.db.query(`UPDATE subtasks SET ${set.sql} WHERE id = $${set.values.length + 1}`, [...set.values, id]);
    }
    return this.findSubtask(id);
  }

  async deleteSubtask(id: string): Promise<void> {
    await this.db.query('DELETE FROM subtasks WHERE id = $1', [id]);
  }
}
