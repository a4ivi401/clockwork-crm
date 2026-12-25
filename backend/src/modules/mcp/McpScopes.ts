export const MCP_SCOPES = ['read', 'time:write', 'time:delete', 'reports:write', 'work:write'] as const;
export type McpScope = (typeof MCP_SCOPES)[number];

export interface McpPrincipal {
  userId: string;
  tokenId: string;
  scopes: Set<McpScope>;
}

export function hasScope(scopes: ReadonlySet<string>, required: McpScope): boolean {
  return scopes.has(required);
}
