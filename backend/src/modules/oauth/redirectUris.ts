/** Only Claude may receive authorization codes: its hosted apps and, on the user's own machine, Claude Code. */
const HOSTED = new Set(['https://claude.ai/api/mcp/auth_callback', 'https://claude.com/api/mcp/auth_callback']);
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

function parseLoopback(uri: string): URL | null {
  if (!URL.canParse(uri)) return null;
  const url = new URL(uri);
  return url.protocol === 'http:' && LOOPBACK.has(url.hostname) && !url.username && !url.password && !url.hash ? url : null;
}

export const isAllowedRedirectUri = (uri: string): boolean => HOSTED.has(uri) || parseLoopback(uri) !== null;

/** Exact match, except that loopback ports are ephemeral (RFC 8252 §7.3). */
export function matchesRedirectUri(registered: string[], uri: string): boolean {
  if (!isAllowedRedirectUri(uri)) return false;
  if (registered.includes(uri)) return true;
  const actual = parseLoopback(uri);
  return (
    actual !== null &&
    registered.some((r) => {
      const url = parseLoopback(r);
      return url?.hostname === actual.hostname && url.pathname === actual.pathname && url.search === actual.search;
    })
  );
}
