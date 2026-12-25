import type { Database, Queryable } from '../../core/db/Database.js';
import { buildSet } from '../../core/db/sql.js';

export interface TimeEntry {
  id: string;
  subtaskId: string;
  startedAt: Date;
  endedAt: Date | null;
  note: string;
  seconds: number;
  subtaskTitle: string;
  taskId: string;
  taskTitle: string;
  stageName: string;
  projectId: string;
  projectName: string;
  projectColor: string;
}

const SELECT = `e.id, e.subtask_id AS "subtaskId", e.started_at AS "startedAt", e.ended_at AS "endedAt", e.note,
  EXTRACT(EPOCH FROM (COALESCE(e.ended_at, now()) - e.started_at))::float8 AS seconds,
  st.title AS "subtaskTitle", t.id AS "taskId", t.title AS "taskTitle", s.name AS "stageName",
  p.id AS "projectId", p.name AS "projectName", p.color AS "projectColor"`;
const FROM = `FROM time_entries e JOIN subtasks st ON st.id = e.subtask_id JOIN tasks t ON t.id = st.task_id
  JOIN stages s ON s.id = t.stage_id JOIN projects p ON p.id = s.project_id`;

export interface TimeEntryFilter {
  projectId?: string;
  taskId?: string;
  from?: Date;
  to?: Date;
  limit?: number;
}

export interface TimeEntrySummary {
  count: number;
  totalSeconds: number;
  hasRunning: boolean;
}

export class TimeEntryRepository {
  constructor(private readonly db: Database) {}

  private buildWhere(userId: string, filter: Omit<TimeEntryFilter, 'limit'>): { sql: string; values: unknown[] } {
    const where = ['e.user_id = $1'];
    const values: unknown[] = [userId];
    const add = (sql: string, value: unknown) => {
      values.push(value);
      where.push(sql.replace('?', `$${values.length}`));
    };
    if (filter.projectId) add('p.id = ?', filter.projectId);
    if (filter.taskId) add('t.id = ?', filter.taskId);
    if (filter.from) add('e.started_at >= ?', filter.from);
    if (filter.to) add('e.started_at < ?', filter.to);
    return { sql: where.join(' AND '), values };
  }

  async findById(id: string): Promise<TimeEntry | null> {
    const [row] = await this.db.query<TimeEntry>(`SELECT ${SELECT} ${FROM} WHERE e.id = $1`, [id]);
    return row ?? null;
  }

  async findRunning(userId: string): Promise<TimeEntry | null> {
    const [row] = await this.db.query<TimeEntry>(
      `SELECT ${SELECT} ${FROM} WHERE e.user_id = $1 AND e.ended_at IS NULL`,
      [userId],
    );
    return row ?? null;
  }

  list(userId: string, filter: TimeEntryFilter): Promise<TimeEntry[]> {
    const where = this.buildWhere(userId, filter);
    const limit = filter.limit ?? 1000;
    return this.db.query<TimeEntry>(
      `SELECT ${SELECT} ${FROM} WHERE ${where.sql} ORDER BY e.started_at DESC LIMIT $${where.values.length + 1}`,
      [...where.values, limit],
    );
  }

  async summarize(userId: string, filter: Omit<TimeEntryFilter, 'limit'>): Promise<TimeEntrySummary> {
    const where = this.buildWhere(userId, filter);
    const [row] = await this.db.query<TimeEntrySummary>(
      `SELECT COUNT(*)::int AS count,
              COALESCE(SUM(EXTRACT(EPOCH FROM (COALESCE(e.ended_at, now()) - e.started_at))), 0)::float8 AS "totalSeconds",
              COALESCE(BOOL_OR(e.ended_at IS NULL), false) AS "hasRunning"
       ${FROM} WHERE ${where.sql}`,
      where.values,
    );
    return row!;
  }

  async findOverlappingIds(userId: string, startedAt: Date, endedAt: Date, excludeId: string): Promise<string[]> {
    const rows = await this.db.query<{ id: string }>(
      `SELECT id FROM time_entries
       WHERE user_id = $1 AND id <> $2
         AND started_at < $4::timestamptz
         AND COALESCE(ended_at, now()) > $3::timestamptz
       ORDER BY started_at DESC
       LIMIT 50`,
      [userId, excludeId, startedAt, endedAt],
    );
    return rows.map((r) => r.id);
  }

  async stopRunning(tx: Queryable, userId: string, at: Date): Promise<string | null> {
    const res = await tx.query<{ id: string }>(
      `UPDATE time_entries SET ended_at = GREATEST($2::timestamptz, started_at)
       WHERE user_id = $1 AND ended_at IS NULL RETURNING id`,
      [userId, at],
    );
    return res.rows[0]?.id ?? null;
  }

  async insert(
    tx: Queryable,
    data: { userId: string; subtaskId: string; startedAt: Date; endedAt: Date | null; note: string },
  ): Promise<string> {
    const res = await tx.query<{ id: string }>(
      `INSERT INTO time_entries (user_id, subtask_id, started_at, ended_at, note)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [data.userId, data.subtaskId, data.startedAt, data.endedAt, data.note],
    );
    return res.rows[0]!.id;
  }

  async update(
    id: string,
    patch: Partial<{ subtaskId: string; startedAt: Date; endedAt: Date | null; note: string }>,
  ): Promise<void> {
    const set = buildSet({ subtaskId: 'subtask_id', startedAt: 'started_at', endedAt: 'ended_at', note: 'note' }, patch);
    if (!set.sql) return;
    await this.db.query(`UPDATE time_entries SET ${set.sql} WHERE id = $${set.values.length + 1}`, [...set.values, id]);
  }

  async delete(id: string): Promise<void> {
    await this.db.query('DELETE FROM time_entries WHERE id = $1', [id]);
  }
}
