import { McpServer } from '@modelcontextprotocol/server';
import type { Locale } from '../../core/i18n/Locale.js';
import type { ArtifactService } from '../artifacts/ArtifactService.js';
import type { ExportService } from '../exports/ExportService.js';
import type { ProjectService } from '../projects/ProjectService.js';
import type { SearchRepository } from '../search/SearchRepository.js';
import type { WorkItemService } from '../tasks/WorkItemService.js';
import type { TimerService } from '../time/TimerService.js';
import type { UserRepository } from '../users/UserRepository.js';
import type { ErrorLogger } from './McpToolError.js';
import { hasScope, type McpPrincipal } from './McpScopes.js';
import { registerReadTools } from './tools/readTools.js';
import { registerReportTools } from './tools/reportTools.js';
import { registerTimeTools } from './tools/timeTools.js';
import { registerWorkTools } from './tools/workTools.js';

export interface McpDeps {
  users: UserRepository;
  projects: ProjectService;
  workItems: WorkItemService;
  timer: TimerService;
  artifacts: ArtifactService;
  exports: ExportService;
  search: SearchRepository;
  timezone: string;
  logger: ErrorLogger;
}

export class McpServerFactory {
  constructor(private readonly deps: McpDeps) {}

  build(principal: McpPrincipal, locale: Locale): McpServer {
    const server = new McpServer({ name: 'clockwork-crm', version: '1.0.0' });
    const { userId, scopes } = principal;

    if (hasScope(scopes, 'read')) {
      registerReadTools(server, this.deps, userId, locale);
    }
    if (hasScope(scopes, 'time:write') || hasScope(scopes, 'time:delete')) {
      registerTimeTools(server, this.deps, userId, scopes, locale);
    }
    if (hasScope(scopes, 'reports:write')) {
      registerReportTools(server, this.deps, userId, locale);
    }
    if (hasScope(scopes, 'work:write')) {
      registerWorkTools(server, this.deps, userId, locale);
    }

    return server;
  }
}
