import type { ReportLanguage } from './ReportLabels.js';
import type { Database } from '../../core/db/Database.js';
import type { ReportSnapshot } from './ReportSnapshot.js';

export interface ExportRecord {
  id: string;
  projectId: string | null;
  projectName: string;
  reportNumber: number;
  periodFrom: string;
  periodTo: string;
  totalHours: number;
  totalUsd: number;
  exchangeRate: number | null;
  createdAt: Date;
  language: ReportLanguage;
}

export interface ExportWithSnapshot extends ExportRecord {
  snapshot: ReportSnapshot;
}

const SELECT = `id, COALESCE(snapshot->>'language', 'uk') AS language, project_id AS "projectId", project_name AS "projectName", report_number AS "reportNumber",
  period_from AS "periodFrom", period_to AS "periodTo", total_hours AS "totalHours", total_usd AS "totalUsd",
  exchange_rate AS "exchangeRate", created_at AS "createdAt"`;

export class ExportRepository {
  constructor(private readonly db: Database) {}

  list(userId: string, projectId?: string): Promise<ExportRecord[]> {
    return projectId
      ? this.db.query<ExportRecord>(
          `SELECT ${SELECT} FROM exports WHERE user_id = $1 AND project_id = $2 ORDER BY created_at DESC`,
          [userId, projectId],
        )
      : this.db.query<ExportRecord>(`SELECT ${SELECT} FROM exports WHERE user_id = $1 ORDER BY created_at DESC`, [userId]);
  }

  async find(userId: string, id: string): Promise<ExportWithSnapshot | null> {
    const [row] = await this.db.query<ExportWithSnapshot>(
      `SELECT ${SELECT}, snapshot FROM exports WHERE id = $1 AND user_id = $2`,
      [id, userId],
    );
    return row ?? null;
  }

  async nextReportNumber(userId: string, projectId: string): Promise<number> {
    const [row] = await this.db.query<{ n: number }>(
      'SELECT COALESCE(MAX(report_number), 0)::int + 1 AS n FROM exports WHERE user_id = $1 AND project_id = $2',
      [userId, projectId],
    );
    return row!.n;
  }

  async insert(userId: string, projectId: string, s: ReportSnapshot): Promise<ExportRecord> {
    const [row] = await this.db.query<ExportRecord>(
      `INSERT INTO exports (user_id, project_id, project_name, report_number, period_from, period_to,
         total_hours, total_usd, exchange_rate, snapshot)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING ${SELECT}`,
      [userId, projectId, s.projectName, s.reportNumber, s.periodFrom, s.periodTo, s.totals.hours, s.totals.usd,
        s.exchangeRate, JSON.stringify(s)],
    );
    return row!;
  }

  async delete(userId: string, id: string): Promise<boolean> {
    const rows = await this.db.query('DELETE FROM exports WHERE id = $1 AND user_id = $2 RETURNING id', [id, userId]);
    return rows.length > 0;
  }
}
