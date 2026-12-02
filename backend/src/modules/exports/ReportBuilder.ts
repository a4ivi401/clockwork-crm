import type { Database } from '../../core/db/Database.js';
import type { ReportDetail, ReportRow } from './ReportSnapshot.js';

interface GroupedRow {
  date: string;
  stagePosition: number;
  stage: string;
  taskId: string;
  task: string;
  subtask: string;
  seconds: number;
  notes: string[];
}

export const round2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * Turns closed time entries of a project into report rows.
 * One row per (local date, task) — or per (date, subtask) with detail = 'subtask'.
 * Running timers are excluded: only finished work is billed.
 */
export class ReportBuilder {
  constructor(
    private readonly db: Database,
    private readonly timezone: string,
  ) {}

  async build(projectId: string, from: string, to: string, detail: ReportDetail): Promise<ReportRow[]> {
    const grouped = await this.db.query<GroupedRow>(
      `SELECT to_char((e.started_at AT TIME ZONE $4)::date, 'YYYY-MM-DD') AS date,
              s.position AS "stagePosition", s.name AS stage, t.id AS "taskId", t.title AS task, st.title AS subtask,
              SUM(EXTRACT(EPOCH FROM (e.ended_at - e.started_at)))::float8 AS seconds,
              array_remove(array_agg(NULLIF(trim(e.note), '')), NULL) AS notes
       FROM time_entries e
       JOIN subtasks st ON st.id = e.subtask_id
       JOIN tasks t ON t.id = st.task_id
       JOIN stages s ON s.id = t.stage_id
       WHERE s.project_id = $1
         AND e.ended_at IS NOT NULL
         AND e.started_at >= ($2::date::timestamp AT TIME ZONE $4)
         AND e.started_at <  (($3::date + 1)::timestamp AT TIME ZONE $4)
       GROUP BY 1, s.position, s.name, t.id, t.title, t.position, st.id, st.title, st.position
       ORDER BY 1, s.position, t.position, st.position`,
      [projectId, from, to, this.timezone],
    );
    return detail === 'subtask' ? this.bySubtask(grouped) : this.byTask(grouped);
  }

  private bySubtask(rows: GroupedRow[]): ReportRow[] {
    return rows
      .map((r) => ({
        date: r.date,
        stage: r.stage,
        task: `${r.task} → ${r.subtask}`,
        hours: round2(r.seconds / 3600),
        comment: r.notes.join('; '),
      }))
      .filter((r) => r.hours > 0);
  }

  private byTask(rows: GroupedRow[]): ReportRow[] {
    const merged = new Map<string, { row: ReportRow; seconds: number; parts: string[] }>();
    for (const r of rows) {
      const key = `${r.date}|${r.taskId}`;
      let entry = merged.get(key);
      if (!entry) {
        entry = { row: { date: r.date, stage: r.stage, task: r.task, hours: 0, comment: '' }, seconds: 0, parts: [] };
        merged.set(key, entry);
      }
      entry.seconds += r.seconds;
      entry.parts.push(r.notes.length ? `${r.subtask} (${r.notes.join('; ')})` : r.subtask);
    }
    return [...merged.values()]
      .map(({ row, seconds, parts }) => ({ ...row, hours: round2(seconds / 3600), comment: parts.join(', ') }))
      .filter((r) => r.hours > 0);
  }
}
