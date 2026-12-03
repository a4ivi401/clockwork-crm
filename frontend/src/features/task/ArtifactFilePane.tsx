import { Button } from '@heroui/react';
import {
  Download,
  ExternalLink,
  File,
  FileArchive,
  FileAudio,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Presentation,
  RefreshCw,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { artifactFileUrl } from '../../api/hooks';
import type { Artifact, ArtifactFile } from '../../api/types';
import { t } from '../../i18n';
import { isIosWebApp, onDownloadClick } from '../../lib/download';
import { fileSize } from '../../lib/format';
import { fileExt, previewKind } from './artifactKinds';

function fileIcon(f: ArtifactFile): LucideIcon {
  const ext = fileExt(f.name);
  if (/^(ppt|pptx|odp|key)$/.test(ext)) return Presentation;
  if (/^(xls|xlsx|ods|csv|numbers)$/.test(ext)) return FileSpreadsheet;
  if (/^(zip|rar|7z|tar|gz)$/.test(ext)) return FileArchive;
  if (f.mime.startsWith('image/')) return FileImage;
  if (f.mime.startsWith('video/')) return FileVideo;
  if (f.mime.startsWith('audio/')) return FileAudio;
  if (/^(pdf|doc|docx|odt|rtf|txt|md|pages)$/.test(ext)) return FileText;
  return File;
}

interface Props {
  artifact: Artifact & { file: ArtifactFile };
  onReplace: () => void;
  /** Upload progress 0…1 while the file is being replaced. */
  replacing: number | null;
}

/** "Файл" tab of the artifact drawer: file card with open/download/replace and an in-browser preview where possible. */
export function ArtifactFilePane({ artifact, onReplace, replacing }: Props) {
  const { file } = artifact;
  const kind = previewKind(file.mime);
  const Icon = fileIcon(file);
  // updatedAt changes when the file is replaced, so the browser doesn't show the cached old one.
  const src = `${artifactFileUrl(artifact.id)}?v=${encodeURIComponent(artifact.updatedAt)}`;

  return (
    <div className="flex h-full flex-col gap-3 px-4 py-4 md:px-5">
      <div className="flex items-center gap-3 rounded-xl border border-line px-3.5 py-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-wash text-ink-2">
          <Icon size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium" title={file.name}>{file.name}</div>
          <div className="num text-xs text-ink-3">
            {(fileExt(file.name) || t('файл')).toUpperCase()} · {fileSize(file.size)}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {/* In the iOS Home Screen app a new window has no session cookie. */}
          {kind && !isIosWebApp() && (
            <a
              href={src}
              target="_blank"
              rel="noopener"
              aria-label={t('Открыть в новой вкладке')}
              title={t('Открыть в новой вкладке')}
              className="flex size-9 items-center justify-center rounded-lg text-ink-2 hover:bg-wash hover:text-ink"
            >
              <ExternalLink size={15} />
            </a>
          )}
          <a
            href={artifactFileUrl(artifact.id, true)}
            onClick={onDownloadClick(artifactFileUrl(artifact.id, true))}
            download
            aria-label={t('Скачать')}
            title={t('Скачать')}
            className="flex size-9 items-center justify-center rounded-lg text-ink-2 hover:bg-wash hover:text-ink"
          >
            <Download size={15} />
          </a>
          <Button isIconOnly variant="ghost" size="sm" aria-label={t('Заменить файл')} onPress={onReplace} isDisabled={replacing !== null}>
            <RefreshCw size={14} className={replacing !== null ? 'animate-spin' : ''} />
          </Button>
        </div>
      </div>
      {replacing !== null && (
        <div className="num text-xs text-ink-3">{t('Загрузка… {p}%', { p: Math.round(replacing * 100) })}</div>
      )}

      <div className="min-h-0 flex-1">
        {kind === 'pdf' ? (
          <PdfPreview src={src} title={file.name} />
        ) : kind === 'image' ? (
          <div className="flex h-full items-start justify-center overflow-auto rounded-xl bg-canvas p-3">
            <img src={src} alt={file.name} className="max-w-full rounded-md" />
          </div>
        ) : kind === 'video' ? (
          <video src={src} controls className="max-h-full w-full rounded-xl bg-ink" />
        ) : kind === 'audio' ? (
          <audio src={src} controls className="w-full" />
        ) : kind === 'text' ? (
          <TextPreview src={src} size={file.size} />
        ) : (
          <div className="flex flex-col items-center gap-3 rounded-xl bg-canvas px-6 py-10 text-center text-sm text-ink-2">
            {t('Предпросмотр этого формата в браузере недоступен — скачайте файл, чтобы открыть его.')}
            <a
              href={artifactFileUrl(artifact.id, true)}
              onClick={onDownloadClick(artifactFileUrl(artifact.id, true))}
              download
              className="flex h-9 items-center gap-2 rounded-lg border border-line bg-card px-3.5 text-[13px] font-medium text-ink hover:bg-wash"
            >
              <Download size={14} /> {t('Скачать')} · <span className="num">{fileSize(file.size)}</span>
            </a>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * The PDF is fetched into a blob: URL — X-Frame-Options (DENY at Caddy) would block framing the API response itself.
 */
function PdfPreview({ src, title }: { src: string; title: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;
    setUrl(null);
    setFailed(false);
    fetch(src, { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((b) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(new Blob([b], { type: 'application/pdf' }));
        setUrl(objectUrl);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src]);

  if (failed) return <div className="text-sm text-timer">{t('Не удалось загрузить файл')}</div>;
  if (!url) return <div className="h-full animate-pulse rounded-xl bg-canvas" />;
  return <iframe src={url} title={title} className="h-full min-h-[60dvh] w-full rounded-xl border border-line bg-canvas md:min-h-0" />;
}

const TEXT_PREVIEW_LIMIT = 1_000_000;

function TextPreview({ src, size }: { src: string; size: number }) {
  const [text, setText] = useState<string | null>(null);
  const tooBig = size > TEXT_PREVIEW_LIMIT;

  useEffect(() => {
    if (tooBig) return;
    let cancelled = false;
    fetch(src, { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.text() : ''))
      .then((s) => !cancelled && setText(s))
      .catch(() => !cancelled && setText(''));
    return () => {
      cancelled = true;
    };
  }, [src, tooBig]);

  if (tooBig) return <div className="text-sm text-ink-2">{t('Файл слишком большой для предпросмотра — скачайте его.')}</div>;
  return (
    <pre className="num h-full overflow-auto rounded-xl bg-canvas p-4 text-[13px] leading-relaxed whitespace-pre-wrap">{text ?? ''}</pre>
  );
}
