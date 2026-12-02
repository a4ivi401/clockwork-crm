import type { AccessGuard } from '../../core/db/AccessGuard.js';
import { NotFoundError, ValidationError } from '../../core/errors/AppError.js';
import type { ProjectRepository } from '../projects/ProjectRepository.js';
import type { StageRepository } from '../stages/StageRepository.js';
import type { UserRepository } from '../users/UserRepository.js';
import type { ExportRecord, ExportRepository, ExportWithSnapshot } from './ExportRepository.js';
import type { ExchangeRateProvider } from './ExchangeRateProvider.js';
import { round2, type ReportBuilder } from './ReportBuilder.js';
import { DEFAULT_REPORT_LANGUAGE, type ReportLanguage } from './ReportLabels.js';
import type { ReportDetail, ReportSnapshot } from './ReportSnapshot.js';
import type { XlsxReportRenderer } from './XlsxReportRenderer.js';

export interface ExportRequest {
  projectId: string;
  from: string;
  to: string;
  detail: ReportDetail;
  language?: ReportLanguage;
  // Optional overrides of header fields; defaults come from profile/project.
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

export class ExportService {
  constructor(
    private readonly exports: ExportRepository,
    private readonly projects: ProjectRepository,
    private readonly stages: StageRepository,
    private readonly users: UserRepository,
    private readonly builder: ReportBuilder,
    private readonly renderer: XlsxReportRenderer,
    private readonly rates: ExchangeRateProvider,
    private readonly guard: AccessGuard,
  ) {}

  async defaults(userId: string, projectId: string): Promise<ExportDefaults> {
    await this.guard.assert('project', projectId, userId);
    const [user, project, reportNumber] = await Promise.all([
      this.users.findById(userId),
      this.projects.findById(projectId),
      this.exports.nextReportNumber(userId, projectId),
    ]);
    return {
      reportNumber,
      executor: user!.name,
      client: project!.clientName,
      hourlyRate: project!.hourlyRate ?? user!.hourlyRate,
      paymentDetails: user!.paymentDetails,
    };
  }

  exchangeRate(date: string): Promise<number> {
    return this.rates.usdToUah(date);
  }

  /** Builds the report without saving it. */
  async preview(userId: string, req: ExportRequest): Promise<ReportSnapshot> {
    if (req.from > req.to) throw new ValidationError('export.periodOrder');
    const [defaults, project, stages, rows] = await Promise.all([
      this.defaults(userId, req.projectId), // also enforces ownership
      this.projects.findById(req.projectId),
      this.stages.listByProject(req.projectId),
      this.builder.build(req.projectId, req.from, req.to, req.detail),
    ]);

    const hourlyRate = req.hourlyRate ?? defaults.hourlyRate;
    const exchangeRate = req.exchangeRate === undefined ? null : req.exchangeRate;
    const hours = round2(rows.reduce((sum, r) => sum + r.hours, 0));
    const usd = round2(hours * hourlyRate);

    return {
      version: 1,
      language: req.language ?? DEFAULT_REPORT_LANGUAGE,
      reportNumber: req.reportNumber ?? defaults.reportNumber,
      periodFrom: req.from,
      periodTo: req.to,
      projectName: project!.name,
      executor: req.executor ?? defaults.executor,
      client: req.client ?? defaults.client,
      hourlyRate,
      exchangeRate,
      paymentDetails: req.paymentDetails ?? defaults.paymentDetails,
      stages: stages.map((s) => s.name),
      rows,
      totals: { hours, usd, uah: exchangeRate === null ? null : round2(usd * exchangeRate) },
    };
  }

  async create(userId: string, req: ExportRequest): Promise<ExportRecord> {
    const snapshot = await this.preview(userId, req);
    if (snapshot.rows.length === 0) throw new ValidationError('export.empty');
    return this.exports.insert(userId, req.projectId, snapshot);
  }

  list(userId: string, projectId?: string): Promise<ExportRecord[]> {
    return this.exports.list(userId, projectId);
  }

  async get(userId: string, id: string): Promise<ExportWithSnapshot> {
    const found = await this.exports.find(userId, id);
    if (!found) throw new NotFoundError('notFound.export');
    return found;
  }

  async file(userId: string, id: string): Promise<{ name: string; data: Buffer }> {
    const { snapshot } = await this.get(userId, id);
    return { name: this.renderer.fileName(snapshot), data: await this.renderer.render(snapshot) };
  }

  async delete(userId: string, id: string): Promise<void> {
    if (!(await this.exports.delete(userId, id))) throw new NotFoundError('notFound.export');
  }
}
