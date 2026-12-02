import type { ReportLanguage } from './ReportLabels.js';

/** Immutable data of one exported report. Stored as JSONB; the xlsx is always re-rendered from it. */
export interface ReportRow {
  date: string; // YYYY-MM-DD (local to APP_TIMEZONE)
  stage: string;
  task: string;
  hours: number; // rounded to 2 decimals
  comment: string;
}

export interface ReportSnapshot {
  version: 1;
  /** Absent in snapshots saved before reports became multilingual — those are Ukrainian. */
  language?: ReportLanguage;
  reportNumber: number;
  periodFrom: string; // YYYY-MM-DD
  periodTo: string; // YYYY-MM-DD
  projectName: string;
  executor: string;
  client: string;
  hourlyRate: number;
  exchangeRate: number | null;
  paymentDetails: string;
  stages: string[]; // stage names in project order (dropdown list in the sheet)
  rows: ReportRow[];
  totals: { hours: number; usd: number; uah: number | null };
}

export type ReportDetail = 'task' | 'subtask';
