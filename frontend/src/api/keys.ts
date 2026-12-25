/** Central query keys so invalidation stays consistent. */
export const keys = {
  me: ['me'] as const,
  projects: ['projects'] as const,
  project: (id: string) => ['project', id] as const,
  task: (id: string) => ['task', id] as const,
  graph: (taskId: string) => ['graph', taskId] as const,
  timer: ['timer'] as const,
  timeEntries: (filter: object) => ['time-entries', filter] as const,
  timeEntriesAll: ['time-entries'] as const,
  exports: (projectId?: string) => ['exports', projectId ?? 'all'] as const,
  exportsAll: ['exports'] as const,
  exportDefaults: (projectId: string) => ['export-defaults', projectId] as const,
  rate: (date: string) => ['rate', date] as const,
  mcpTokens: ['mcp-tokens'] as const,
};
