import type { Logger } from 'pino';
import type { Config } from '../config/Config.js';
import { AccessGuard } from '../core/db/AccessGuard.js';
import { Database } from '../core/db/Database.js';
import { AuthController } from '../modules/auth/AuthController.js';
import { AuthMiddleware } from '../modules/auth/AuthMiddleware.js';
import { AuthService } from '../modules/auth/AuthService.js';
import { LoginThrottle } from '../modules/auth/LoginThrottle.js';
import { PasswordHasher } from '../modules/auth/PasswordHasher.js';
import { SessionRepository } from '../modules/auth/SessionRepository.js';
import { TokenService } from '../modules/auth/TokenService.js';
import { ArtifactFileStore } from '../modules/artifacts/ArtifactFileStore.js';
import { ArtifactController } from '../modules/artifacts/ArtifactController.js';
import { ArtifactRepository } from '../modules/artifacts/ArtifactRepository.js';
import { ArtifactService } from '../modules/artifacts/ArtifactService.js';
import { ExportController } from '../modules/exports/ExportController.js';
import { ExportRepository } from '../modules/exports/ExportRepository.js';
import { ExportService } from '../modules/exports/ExportService.js';
import { NbuExchangeRateProvider } from '../modules/exports/ExchangeRateProvider.js';
import { ReportBuilder } from '../modules/exports/ReportBuilder.js';
import { XlsxReportRenderer } from '../modules/exports/XlsxReportRenderer.js';
import { ProjectController } from '../modules/projects/ProjectController.js';
import { ProjectRepository } from '../modules/projects/ProjectRepository.js';
import { ProjectService } from '../modules/projects/ProjectService.js';
import { StageRepository } from '../modules/stages/StageRepository.js';
import { TaskRepository } from '../modules/tasks/TaskRepository.js';
import { WorkItemController } from '../modules/tasks/WorkItemController.js';
import { WorkItemService } from '../modules/tasks/WorkItemService.js';
import { TimeController } from '../modules/time/TimeController.js';
import { TimeEntryRepository } from '../modules/time/TimeEntryRepository.js';
import { TimerService } from '../modules/time/TimerService.js';
import { ApiTokenController } from '../modules/mcp/ApiTokenController.js';
import { ApiTokenRepository } from '../modules/mcp/ApiTokenRepository.js';
import { ApiTokenService } from '../modules/mcp/ApiTokenService.js';
import { McpController } from '../modules/mcp/McpController.js';
import { McpServerFactory } from '../modules/mcp/McpServerFactory.js';
import { publicUrlResolver } from '../core/http/publicUrl.js';
import { OAuthConsentController } from '../modules/oauth/OAuthConsentController.js';
import { OAuthController } from '../modules/oauth/OAuthController.js';
import { OAuthRepository } from '../modules/oauth/OAuthRepository.js';
import { OAuthService } from '../modules/oauth/OAuthService.js';
import { SearchController } from '../modules/search/SearchController.js';
import { SearchRepository } from '../modules/search/SearchRepository.js';
import { ProfileController } from '../modules/users/ProfileController.js';
import { UserRepository } from '../modules/users/UserRepository.js';

/** Composition root: the only place where concrete classes are wired together. */
export class Container {
  readonly db: Database;
  readonly users: UserRepository;
  readonly hasher: PasswordHasher;
  readonly authMiddleware: AuthMiddleware;
  readonly mcpController: McpController;
  readonly oauthController: OAuthController;
  readonly artifacts: ArtifactService;
  readonly publicControllers: Record<string, AuthController>;
  readonly protectedControllers: Array<{ path: string; controller: { build(): import('express').Router } }>;

  constructor(
    readonly config: Config,
    logger: Logger,
  ) {
    this.db = new Database(config.databaseUrl);
    const guard = new AccessGuard(this.db);

    // repositories
    this.users = new UserRepository(this.db);
    const projects = new ProjectRepository(this.db);
    const stages = new StageRepository(this.db);
    const tasks = new TaskRepository(this.db);
    const timeEntries = new TimeEntryRepository(this.db);
    const artifacts = new ArtifactRepository(this.db);
    const exports = new ExportRepository(this.db);

    // auth
    this.hasher = new PasswordHasher();
    const tokens = new TokenService(config.jwtSecret, config.jwtTtlHours);
    const auth = new AuthService(this.users, this.hasher, tokens, new LoginThrottle(this.db), new SessionRepository(this.db));
    this.authMiddleware = new AuthMiddleware(auth);

    // services
    const projectService = new ProjectService(projects, stages, tasks, guard);
    const workItems = new WorkItemService(stages, tasks, projects, guard);
    const timer = new TimerService(this.db, timeEntries, guard);
    const artifactFiles = new ArtifactFileStore(config.uploadDir, config.maxUploadBytes);
    const artifactService = new ArtifactService(artifacts, guard, artifactFiles);
    this.artifacts = artifactService;
    const exportService = new ExportService(
      exports,
      projects,
      stages,
      this.users,
      new ReportBuilder(this.db, config.timezone),
      new XlsxReportRenderer(),
      new NbuExchangeRateProvider(),
      guard,
    );

    const publicUrl = publicUrlResolver(config.publicUrl, config.trustedHosts);
    const search = new SearchRepository(this.db);
    const apiTokens = new ApiTokenService(new ApiTokenRepository(this.db));
    const mcpFactory = new McpServerFactory({
      users: this.users,
      projects: projectService,
      workItems,
      timer,
      artifacts: artifactService,
      exports: exportService,
      search,
      timezone: config.timezone,
      logger,
    });
    this.mcpController = new McpController(apiTokens, this.users, mcpFactory, publicUrl);
    const oauth = new OAuthService(new OAuthRepository(this.db));
    this.oauthController = new OAuthController(oauth, publicUrl);

    this.publicControllers = {
      '/auth': new AuthController(auth, tokens, config.cookieSecure),
    };
    this.protectedControllers = [
      { path: '/me', controller: new ProfileController(this.users, this.hasher, config.uploadDir) },
      { path: '/oauth', controller: new OAuthConsentController(oauth, publicUrl) },
      { path: '/mcp-tokens', controller: new ApiTokenController(apiTokens) },
      { path: '/projects', controller: new ProjectController(projectService) },
      { path: '/', controller: new WorkItemController(workItems) },
      { path: '/', controller: new TimeController(timer) },
      { path: '/', controller: new ArtifactController(artifactService, artifactFiles) },
      { path: '/', controller: new ExportController(exportService) },
      { path: '/search', controller: new SearchController(search) },
    ];
  }
}
