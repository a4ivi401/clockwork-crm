/**
 * Builds "col = $n" SET fragments from a camelCase patch object.
 * Only keys present in `columns` and not `undefined` are included (null is kept).
 */
export function buildSet(
  columns: Record<string, string>,
  patch: Record<string, unknown>,
  startIndex = 1,
): { sql: string; values: unknown[] } {
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const [key, col] of Object.entries(columns)) {
    const value = patch[key];
    if (value === undefined) continue;
    values.push(value);
    sets.push(`${col} = $${startIndex + values.length - 1}`);
  }
  return { sql: sets.join(', '), values };
}
