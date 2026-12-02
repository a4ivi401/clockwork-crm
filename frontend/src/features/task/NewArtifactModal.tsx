import { Button, Input, Label, TextField } from '@heroui/react';
import { Upload, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Artifact, ArtifactKind } from '../../api/types';
import { AppModal } from '../../components/AppModal';
import { KIND_ORDER, KINDS, titleFromMarkdown } from './artifactKinds';
import { t } from '../../i18n';

export interface NewArtifactValues {
  kind: ArtifactKind;
  title: string;
  content: string;
  linkTo: string[];
}

interface Props {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  existing: Artifact[];
  /** Pre-filled values, e.g. from a dropped .md file. */
  initial?: Partial<NewArtifactValues> | null;
  onCreate: (v: NewArtifactValues) => Promise<unknown>;
}

/** Frame 18: kind, title, links as chips, optional .md import. */
export function NewArtifactModal({ isOpen, onOpenChange, existing, initial, onCreate }: Props) {
  const [v, setV] = useState<NewArtifactValues>({ kind: 'doc', title: '', content: '', linkTo: [] });
  const [fileName, setFileName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setV({ kind: 'doc', title: '', content: '', linkTo: [], ...initial });
    setFileName(initial?.content ? t('импортированный файл') : null);
  }, [isOpen, initial]);

  const readFile = async (file: File) => {
    if (file.size > 1_000_000) return;
    const text = await file.text();
    setFileName(file.name);
    setV((s) => ({ ...s, content: text, title: s.title || titleFromMarkdown(text, file.name) }));
  };

  const submit = async () => {
    if (!v.title.trim() || busy) return;
    setBusy(true);
    try {
      await onCreate({ ...v, title: v.title.trim() });
      onOpenChange(false);
    } finally {
      setBusy(false);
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
          <Button isDisabled={!v.title.trim()} isPending={busy} onPress={submit}>{t('Создать и открыть')}</Button>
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
        onClick={() => fileRef.current?.click()}
        className={`flex cursor-pointer items-center gap-3 rounded-[10px] border border-dashed px-4 py-3.5 text-[13px] transition-colors ${
          dragOver ? 'border-ink bg-canvas' : 'border-[#D5D2CA] text-ink-2 hover:border-ink-3'
        }`}
      >
        <Upload size={16} className="text-ink-3" />
        {fileName ? (
          <span>
            {t('Импортировано:')} <span className="font-medium text-ink">{fileName}</span> · <span className="num">{v.content.length}</span> {t('симв.')}
          </span>
        ) : (
          <span>{t('Перетащите .md файл или нажмите, чтобы выбрать')}</span>
        )}
        <input
          ref={fileRef}
          type="file"
          accept=".md,.markdown,.txt,text/markdown,text/plain"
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
