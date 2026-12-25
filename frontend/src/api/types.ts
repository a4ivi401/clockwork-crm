import type { Locale } from '../i18n';

// Mirrors backend DTOs (backend/src/modules/**). Dates arrive as ISO strings.

export interface User {
  id: string;
  login: string;
  name: string;
  avatarUrl: string | null;
  hourlyRate: number;
  paymentDetails: string;
  locale: Locale;
}

export interface Project {
  id: string;
  name: string;
  clientName: string;
  description: string;
  color: string;
  hourlyRate: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectSummary extends Project {
  trackedSeconds: number;
  subtaskCount: number;
  subtaskDone: number;
  taskCount: number;
}

export interface Subtask {
  id: string;
  taskId: string;
  title: string;
  isDone: boolean;
  position: number;
  trackedSeconds: number;
}

export interface Task {
  id: string;
  stageId: string;
  title: string;
  description: string;
  isDone: boolean;
  position: number;
}

export interface TaskNode extends Task {
  progress: number;
  trackedSeconds: number;
  subtasks: Subtask[];
}

export interface StageNode {
  id: string;
  projectId: string;
  name: string;
  position: number;
  progress: number;
  trackedSeconds: number;
  tasks: TaskNode[];
}

export interface ProjectTree extends Project {
  progress: number;
  trackedSeconds: number;
  stages: StageNode[];
}

export interface TaskDetails extends TaskNode {
  projectId: string;
}

export interface TimeEntry {
  id: string;
  subtaskId: string;
  startedAt: string;
  endedAt: string | null;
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

export type ArtifactKind = 'doc' | 'note' | 'link' | 'other';

export interface ArtifactFile {
  name: string;
  mime: string;
  size: number;
}

export interface Artifact {
  id: string;
  taskId: string;
  title: string;
  kind: ArtifactKind;
  /** Markdown text; for file artifacts — notes about the file. */
  content: string;
  file: ArtifactFile | null;
  posX: number;
  posY: number;
  createdAt: string;
  updatedAt: string;
}

export interface ArtifactLink {
  id: string;
  taskId: string;
  sourceId: string;
  targetId: string;
  label: string;
}

export interface ReportRow {
  date: string;
  stage: string;
  task: string;
  hours: number;
  comment: string;
}

export interface ReportSnapshot {
  version: 1;
  reportNumber: number;
  periodFrom: string;
  periodTo: string;
  projectName: string;
  executor: string;
  client: string;
  hourlyRate: number;
  exchangeRate: number | null;
  paymentDetails: string;
  stages: string[];
  rows: ReportRow[];
  totals: { hours: number; usd: number; uah: number | null };
  language?: Locale;
}

export type ReportDetail = 'task' | 'subtask';

export interface ExportRequest {
  projectId: string;
  from: string;
  to: string;
  detail: ReportDetail;
  language: Locale;
  reportNumber?: number;
  executor?: string;
  client?: string;
  hourlyRate?: number;
  exchangeRate?: number | null;
  paymentDetails?: string;
}

export interface ExportDefaults {
  reportNumber: number;
  executor: string;
  client: string;
  hourlyRate: number;
  paymentDetails: string;
}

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
  language: Locale;
  createdAt: string;
}

export type McpScope = 'read' | 'time:write' | 'time:delete' | 'reports:write' | 'work:write';

export interface OAuthRequestInfo {
  clientName: string;
  redirectHost: string;
  requestedScopes: McpScope[];
}

export interface McpToken {
  id: string;
  userId: string;
  name: string;
  tokenPrefix: string;
  scopes: McpScope[];
  expiresAt: string | null;
  revokedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface CreateMcpTokenRequest {
  name: string;
  scopes: McpScope[];
  expiresInDays?: number | null;
}

export interface CreateMcpTokenResponse {
  token: McpToken;
  plainToken: string;
}
