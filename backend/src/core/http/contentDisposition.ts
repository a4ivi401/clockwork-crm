/** RFC 6266 attachment header that survives non-ASCII (e.g. Cyrillic) file names. */
export function contentDisposition(filename: string, type: 'attachment' | 'inline' = 'attachment'): string {
  const safe = filename.replace(/[\\/:*?"<>|\r\n]+/g, '_').slice(0, 200);
  const ascii = safe.replace(/[^\x20-\x7e]/g, '_');
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(safe)}`;
}
