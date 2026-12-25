import type { McpScope, McpToken } from '../../api/types';
import { t } from '../../i18n';

export interface ScopeMeta {
  id: McpScope;
  label: string;
  description: string;
  tools: string[];
  danger?: boolean;
}

export const SCOPE_LIST: ScopeMeta[] = [
  {
    id: 'read',
    label: t('Чтение данных'),
    description: t('Проекты, задачи, артефакты, поиск, журнал времени, таймер, курс НБУ и превью отчётов'),
    tools: [
      'profile_get',
      'search',
      'projects_list',
      'project_get',
      'task_get',
      'artifact_get',
      'timer_get',
      'time_list',
      'exchange_rate_get',
      'export_defaults',
      'export_preview',
      'exports_list',
      'export_get',
    ],
  },
  {
    id: 'time:write',
    label: t('Таймер и время'),
    description: t('Запуск и остановка таймера, добавление ручных записей и редактирование времени'),
    tools: ['timer_start', 'timer_stop', 'time_add', 'time_update'],
  },
  {
    id: 'reports:write',
    label: t('Создание отчётов'),
    description: t('Сохранение неизменяемых снапшотов отчётов для последующего скачивания .xlsx. Включает чтение данных'),
    tools: ['export_create'],
  },
  {
    id: 'work:write',
    label: t('Проекты, задачи и артефакты'),
    description: t('Создание и обновление проектов, этапов, задач, подзадач, markdown-артефактов и связей'),
    tools: [
      'project_create',
      'project_update',
      'stage_create',
      'stage_update',
      'task_create',
      'task_update',
      'subtask_create',
      'subtask_update',
      'artifact_create',
      'artifact_update',
      'artifact_link',
      'artifact_unlink',
    ],
  },
  {
    id: 'time:delete',
    label: t('Удаление записей времени'),
    description: t('Безвозвратное удаление записей времени. Включайте только при необходимости'),
    tools: ['time_delete'],
    danger: true,
  },
];

/** Saving a report starts with a preview, which needs read access — keep the two consistent. */
export function toggleScope(scopes: McpScope[], scope: McpScope, on: boolean): McpScope[] {
  if (on) return [...new Set<McpScope>([...scopes, scope, ...(scope === 'reports:write' ? (['read'] as const) : [])])];
  return scopes.filter((s) => s !== scope && !(scope === 'read' && s === 'reports:write'));
}

export const SCOPE_PRESETS: Array<{ id: string; label: string; scopes: McpScope[] }> = [
  { id: 'readonly', label: t('Только чтение'), scopes: ['read'] },
  { id: 'standard', label: t('Стандартный'), scopes: ['read', 'time:write', 'reports:write'] },
  { id: 'full', label: t('С задачами и артефактами'), scopes: ['read', 'time:write', 'reports:write', 'work:write'] },
];

export type TokenStatus = 'active' | 'expired' | 'revoked';

export function tokenStatus(token: McpToken): TokenStatus {
  if (token.revokedAt) return 'revoked';
  if (token.expiresAt && new Date(token.expiresAt).getTime() <= Date.now()) return 'expired';
  return 'active';
}

export function mcpEndpointUrl(): string {
  return `${window.location.origin}/api/mcp`;
}

export type McpClient = 'claude-code' | 'cursor' | 'claude-desktop' | 'curl';

/** Ready-to-paste setup for each client: they disagree on how a remote server is described. */
export function clientSnippet(client: McpClient, token: string, url = mcpEndpointUrl()): string {
  const headers = { Authorization: `Bearer ${token}` };
  const config = (server: object) => JSON.stringify({ mcpServers: { 'clockwork-crm': server } }, null, 2);
  switch (client) {
    case 'claude-code':
      return `claude mcp add --transport http clockwork-crm ${url} \\\n  --header "Authorization: Bearer ${token}"`;
    case 'cursor':
      return config({ url, headers });
    case 'claude-desktop': {
      // The config file only starts local processes, so the remote server goes through the mcp-remote bridge.
      // The header value is passed via env because some shells split arguments on spaces.
      const { protocol, hostname } = new URL(url);
      const insecure = protocol === 'http:' && !['localhost', '127.0.0.1'].includes(hostname);
      return config({
        command: 'npx',
        args: ['-y', 'mcp-remote', url, '--header', 'Authorization:${AUTH_HEADER}', ...(insecure ? ['--allow-http'] : [])],
        env: { AUTH_HEADER: headers.Authorization },
      });
    }
    case 'curl':
      return curlCheckCommand(token, url);
  }
}

function curlCheckCommand(token: string, url = mcpEndpointUrl()): string {
  return [
    `curl -sS -X POST "${url}" \\`,
    `  -H "Authorization: Bearer ${token}" \\`,
    `  -H "Content-Type: application/json" \\`,
    `  -H "Accept: application/json, text/event-stream" \\`,
    `  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'`,
  ].join('\n');
}
