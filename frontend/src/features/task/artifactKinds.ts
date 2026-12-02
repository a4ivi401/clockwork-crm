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
