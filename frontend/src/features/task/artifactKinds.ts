import { FileText, Link2, Paperclip, StickyNote, type LucideIcon } from 'lucide-react';
import type { ArtifactKind } from '../../api/types';
import { t } from '../../i18n';

export const KINDS: Record<ArtifactKind, { label: string; icon: LucideIcon }> = {
  doc: { label: t('Документ'), icon: FileText },
  note: { label: t('Заметка'), icon: StickyNote },
  link: { label: t('Ссылка'), icon: Link2 },
  other: { label: t('Другое'), icon: Paperclip },
};

export const KIND_ORDER: ArtifactKind[] = ['doc', 'note', 'link', 'other'];

/** First markdown heading, or the file name without extension. */
export function titleFromMarkdown(content: string, fallback: string): string {
  const h = content.match(/^#\s+(.+)$/m)?.[1]?.trim();
  return (h || fallback.replace(/\.(md|markdown|txt)$/i, '')).slice(0, 300);
}

/** .md / .txt are imported as editable text; anything else is uploaded as a file. */
export const isTextImport = (name: string) => /\.(md|markdown|txt)$/i.test(name);

/** "Отчёт.final.pdf" → "Отчёт.final" */
export const titleFromFileName = (name: string) => (name.replace(/\.[^.]+$/, '').trim() || name).slice(0, 300);

/** "deck.PPTX" → "pptx" */
export const fileExt = (name: string) => name.match(/\.([a-z0-9]{1,10})$/i)?.[1]?.toLowerCase() ?? '';

export type PreviewKind = 'pdf' | 'image' | 'video' | 'audio' | 'text';

/** Mirrors the server's inline whitelist (ArtifactFileStore): only these open in the browser. */
export function previewKind(mime: string): PreviewKind | null {
  if (mime === 'application/pdf') return 'pdf';
  if (/^image\/(png|jpeg|gif|webp|avif)$/.test(mime)) return 'image';
  if (/^video\/(mp4|webm)$/.test(mime)) return 'video';
  if (/^audio\/(mpeg|mp4|ogg|wav|webm)$/.test(mime)) return 'audio';
  if (mime === 'text/plain') return 'text';
  return null;
}
