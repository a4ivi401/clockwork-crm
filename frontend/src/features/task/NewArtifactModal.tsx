import { Button, Input, Label, TextField } from '@heroui/react';
import { Paperclip, Upload, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Artifact, ArtifactKind } from '../../api/types';
import { AppModal } from '../../components/AppModal';
import { fileSize } from '../../lib/format';
import { isTextImport, KIND_ORDER, KINDS, titleFromFileName, titleFromMarkdown } from './artifactKinds';
import { t } from '../../i18n';

export interface NewArtifactValues {
  kind: ArtifactKind;
  title: string;
  content: string;
  linkTo: string[];
  /** Uploaded as is (pdf, docx, pptx, …); `content` stays empty. */
  file: File | null;
}

interface Props {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  existing: Artifact[];
  /** Pre-filled values, e.g. from a dropped file. */
  initial?: Partial<NewArtifactValues> | null;
  /** `onProgress` reports upload progress 0…1 for file artifacts. */
  onCreate: (v: NewArtifactValues, onProgress: (f: number) => void) => Promise<unknown>;
}

const EMPTY: NewArtifactValues = { kind: 'doc', title: '', content: '', linkTo: [], file: null };

/** Frame 18: kind, title, links as chips, optional .md import or any file to attach. */
export function NewArtifactModal({ isOpen, onOpenChange, existing, initial, onCreate }: Props) {
  const [v, setV] = useState<NewArtifactValues>(EMPTY);
  const [fileName, setFileName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setV({ ...EMPTY, ...initial });
    setFileName(initial?.file?.name ?? (initial?.content ? t('импортированный файл') : null));
    setProgress(null);
  }, [isOpen, initial]);

  const readFile = async (file: File) => {
    if (isTextImport(file.name) && file.size <= 1_000_000) {
      const text = await file.text();
      setFileName(file.name);
      setV((s) => ({ ...s, file: null, content: text, title: s.title || titleFromMarkdown(text, file.name) }));
    } else {
      setFileName(file.name);
      setV((s) => ({ ...s, file, content: '', title: s.title || titleFromFileName(file.name) }));
    }
  };

  const clearFile = () => {
    setFileName(null);
    setV((s) => ({ ...s, file: null, content: '' }));
  };

  const submit = async () => {
    if (!v.title.trim() || busy) return;
    setBusy(true);
    try {
      await onCreate({ ...v, title: v.title.trim() }, setProgress);
      onOpenChange(false);
    } catch {
      // the caller shows the toast; keep the modal open to retry
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const available = existing.filter((a) => !v.linkTo.includes(a.id));

  return (
    <AppModal
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={t('Новый артефакт')}
      width={520}
      footer={
        <>
          <Button variant="secondary" onPress={() => onOpenChange(false)}>{t('Отмена')}</Button>
          <Button isDisabled={!v.title.trim()} isPending={busy} onPress={submit}>
            {progress !== null && progress < 1 ? (
              <span className="num">{t('Загрузка… {p}%', { p: Math.round(progress * 100) })}</span>
            ) : (
              t('Создать и открыть')
            )}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label={t('Тип')}>
        {KIND_ORDER.map((k) => {
          const I = KINDS[k].icon;
          const on = v.kind === k;
          return (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setV((s) => ({ ...s, kind: k }))}
              className={`flex flex-col items-center gap-1.5 rounded-[10px] border py-3 text-xs transition-colors ${
                on ? 'border-ink bg-canvas font-medium' : 'border-line text-ink-2 hover:border-ink-3'
              }`}
            >
              <I size={17} />
              {KINDS[k].label}
            </button>
          );
        })}
      </div>
      <TextField value={v.title} onChange={(title) => setV((s) => ({ ...s, title }))} autoFocus>
        <Label className="text-xs font-medium text-ink-2">{t('Название')}</Label>
        <Input placeholder={t('Например, Бриф от клиента')} maxLength={300} onKeyDown={(e) => e.key === 'Enter' && void submit()} />
      </TextField>

      {existing.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-ink-2">{t('Связать с')}</span>
          <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-lg border border-line px-2 py-1.5">
            {v.linkTo.map((id) => (
              <span key={id} className="flex items-center gap-1 rounded-full bg-wash py-0.5 pr-1 pl-2.5 text-xs">
                {existing.find((a) => a.id === id)?.title}
                <button
                  type="button"
                  aria-label={t('Убрать')}
                  onClick={() => setV((s) => ({ ...s, linkTo: s.linkTo.filter((x) => x !== id) }))}
                  className="flex size-4 items-center justify-center rounded-full text-ink-3 hover:bg-line"
                >
                  <X size={10} />
                </button>
              </span>
            ))}
            {available.length > 0 && (
              <select
                value=""
                onChange={(e) => e.target.value && setV((s) => ({ ...s, linkTo: [...s.linkTo, e.target.value] }))}
                className="min-w-0 flex-1 bg-transparent text-[13px] text-ink-2 outline-none"
              >
                <option value="">{t('+ добавить связь…')}</option>
                {available.map((a) => (
                  <option key={a.id} value={a.id}>{a.title}</option>
                ))}
              </select>
            )}
          </div>
        </div>
      )}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const f = e.dataTransfer.files[0];
          if (f) void readFile(f);
        }}
        onClick={() => !busy && fileRef.current?.click()}
        className={`flex cursor-pointer items-center gap-3 rounded-[10px] border border-dashed px-4 py-3.5 text-[13px] transition-colors ${
          dragOver ? 'border-ink bg-canvas' : 'border-[#D5D2CA] text-ink-2 hover:border-ink-3'
        }`}
      >
        {v.file ? <Paperclip size={16} className="shrink-0 text-ink-3" /> : <Upload size={16} className="shrink-0 text-ink-3" />}
        {v.file ? (
          <span className="min-w-0 flex-1 truncate">
            {t('Файл:')} <span className="font-medium text-ink">{v.file.name}</span> · <span className="num">{fileSize(v.file.size)}</span>
          </span>
        ) : fileName ? (
          <span className="min-w-0 flex-1 truncate">
            {t('Импортировано:')} <span className="font-medium text-ink">{fileName}</span> · <span className="num">{v.content.length}</span> {t('симв.')}
          </span>
        ) : (
          <span className="flex-1">{t('Перетащите файл (PDF, DOCX, презентацию…) или нажмите, чтобы выбрать. Текст из .md импортируется для редактирования')}</span>
        )}
        {fileName && !busy && (
          <button
            type="button"
            aria-label={t('Убрать файл')}
            onClick={(e) => {
              e.stopPropagation();
              clearFile();
            }}
            className="flex size-7 shrink-0 items-center justify-center rounded-full text-ink-3 hover:bg-wash hover:text-ink pointer-coarse:size-9"
          >
            <X size={13} />
          </button>
        )}
        <input
          ref={fileRef}
          type="file"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void readFile(f);
            e.target.value = '';
          }}
        />
      </div>
    </AppModal>
  );
}
