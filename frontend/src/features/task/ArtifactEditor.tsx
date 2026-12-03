import { Button, Dropdown, Label, Separator } from '@heroui/react';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { EditorView } from '@codemirror/view';
import CodeMirror from '@uiw/react-codemirror';
import { Download, MoreHorizontal, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { artifactDownloadUrl, artifactFileUrl, useArtifactActions, type ArtifactGraph } from '../../api/hooks';
import type { Artifact, ArtifactKind } from '../../api/types';
import { download, onDownloadClick } from '../../lib/download';
import { toastError } from '../../lib/errors';
import { time } from '../../lib/format';
import { ArtifactFilePane } from './ArtifactFilePane';
import { fileExt, KIND_ORDER, KINDS } from './artifactKinds';
import { t } from '../../i18n';

type SaveState = { kind: 'idle' } | { kind: 'dirty' } | { kind: 'saving' } | { kind: 'saved'; at: string } | { kind: 'error' };

const editorTheme = EditorView.theme({
  '&': { fontSize: '14px', backgroundColor: 'transparent', height: '100%' },
  '.cm-content': { fontFamily: '"JetBrains Mono Variable", ui-monospace, monospace', padding: '16px 0', lineHeight: '1.65' },
  '.cm-line': { padding: '0 20px' },
  '.cm-gutters': { display: 'none' },
  '&.cm-focused': { outline: 'none' },
  '.cm-activeLine': { backgroundColor: 'transparent' },
  '.cm-cursor': { borderLeftColor: '#1B1B1F' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': { backgroundColor: '#EFEDE8 !important' },
  '.cm-scroller': { overflow: 'auto' },
});

interface Props {
  taskId: string;
  artifact: Artifact;
  graph: ArtifactGraph;
  onClose: () => void;
  onOpen: (id: string) => void;
  onDelete: (a: Artifact) => void;
}

/** Right drawer: editable title/kind, attached file, markdown text with 1 s autosave, preview, links, download. */
export function ArtifactEditor({ taskId, artifact, graph, onClose, onOpen, onDelete }: Props) {
  const actions = useArtifactActions(taskId);
  const hasFile = artifact.file !== null;
  const [tab, setTab] = useState<'file' | 'text' | 'preview'>(hasFile ? 'file' : artifact.content ? 'preview' : 'text');
  const [replacing, setReplacing] = useState<number | null>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState(artifact.title);
  const [content, setContent] = useState(artifact.content);
  const [save, setSave] = useState<SaveState>({ kind: 'saved', at: artifact.updatedAt });
  const pending = useRef<{ title?: string; content?: string }>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mutate = actions.update.mutateAsync;

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const patch = pending.current;
    if (patch.title === undefined && patch.content === undefined) return;
    pending.current = {};
    setSave({ kind: 'saving' });
    try {
      const saved = await mutate({ id: artifact.id, ...patch });
      setSave({ kind: 'saved', at: saved.updatedAt });
    } catch (e) {
      pending.current = { ...patch, ...pending.current };
      setSave({ kind: 'error' });
      toastError(e, t('Не удалось сохранить артефакт'));
    }
  }, [artifact.id, mutate]);

  const schedule = (patch: { title?: string; content?: string }) => {
    pending.current = { ...pending.current, ...patch };
    setSave({ kind: 'dirty' });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 1000);
  };

  // Save pending changes when switching artifacts, closing, or leaving the page.
  useEffect(() => () => void flush(), [flush]);
  useEffect(() => {
    const onUnload = (e: BeforeUnloadEvent) => {
      if (pending.current.title !== undefined || pending.current.content !== undefined) {
        void flush();
        e.preventDefault();
      }
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [flush]);

  // ⌘S saves immediately; Esc closes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void flush();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [flush]);

  const extensions = useMemo(
    () => [markdown({ base: markdownLanguage, codeLanguages: languages }), EditorView.lineWrapping, editorTheme],
    [],
  );

  const byId = new Map(graph.artifacts.map((a) => [a.id, a]));
  const related = graph.links
    .filter((l) => l.sourceId === artifact.id || l.targetId === artifact.id)
    .map((l) => ({ link: l, other: byId.get(l.sourceId === artifact.id ? l.targetId : l.sourceId), outgoing: l.sourceId === artifact.id }))
    .filter((r) => r.other);

  const replaceFile = async (file: File) => {
    setReplacing(0);
    try {
      await actions.replaceFile.mutateAsync({ id: artifact.id, file, onProgress: setReplacing });
      setTab('file');
    } catch (e) {
      toastError(e, t('Не удалось загрузить «{name}»', { name: file.name }));
    } finally {
      setReplacing(null);
    }
  };

  const setKind = (kind: ArtifactKind) =>
    actions.update.mutate({ id: artifact.id, kind }, { onError: (e) => toastError(e) });

  const Icon = KINDS[artifact.kind].icon;
  const words = content.trim() ? content.trim().split(/\s+/).length : 0;

  return (
    <aside className="flex h-full w-[560px] max-w-full flex-col border-l border-line bg-card shadow-[-12px_0_32px_rgba(27,27,31,0.06)] max-md:fixed max-md:inset-0 max-md:z-50 max-md:h-dvh max-md:w-full max-md:border-0 max-md:pt-[env(safe-area-inset-top)] max-md:pb-[env(safe-area-inset-bottom)]">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2.5 md:px-5 md:py-3">
        <Dropdown>
          <Button variant="ghost" size="sm" className="gap-1.5 px-2 text-xs text-ink-2">
            <Icon size={14} /> {KINDS[artifact.kind].label}
          </Button>
          <Dropdown.Popover placement="bottom start" className="min-w-40">
            <Dropdown.Menu onAction={(k) => setKind(k as ArtifactKind)}>
              {KIND_ORDER.map((k) => {
                const I = KINDS[k].icon;
                return (
                  <Dropdown.Item key={k} id={k} textValue={KINDS[k].label}>
                    <I size={14} className="text-ink-3" />
                    <Label>{KINDS[k].label}</Label>
                  </Dropdown.Item>
                );
              })}
            </Dropdown.Menu>
          </Dropdown.Popover>
        </Dropdown>
        <SaveIndicator state={save} />
        <div className="ml-auto flex items-center gap-1">
          {artifact.file ? (
            <a
              href={artifactFileUrl(artifact.id, true)}
              onClick={onDownloadClick(artifactFileUrl(artifact.id, true))}
              className="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-ink-2 hover:bg-wash hover:text-ink max-sm:hidden"
              download
            >
              <Download size={14} /> {fileExt(artifact.file.name) ? `.${fileExt(artifact.file.name)}` : t('Файл')}
            </a>
          ) : (
            <a
              href={artifactDownloadUrl(artifact.id)}
              onClick={(e) => {
                void flush();
                onDownloadClick(artifactDownloadUrl(artifact.id))(e);
              }}
              className="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-ink-2 hover:bg-wash hover:text-ink max-sm:hidden"
              download
            >
              <Download size={14} /> .md
            </a>
          )}
          <input
            ref={replaceInput}
            type="file"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void replaceFile(f);
            }}
          />
          <Dropdown>
            <Button isIconOnly variant="ghost" size="sm" aria-label={t('Ещё')}>
              <MoreHorizontal size={15} />
            </Button>
            <Dropdown.Popover placement="bottom end" className="min-w-44">
              <Dropdown.Menu
                onAction={(k) => {
                  if (k === 'copy') void navigator.clipboard.writeText(content);
                  if (k === 'download') void flush().then(() => download(artifactDownloadUrl(artifact.id)));
                  if (k === 'downloadFile') download(artifactFileUrl(artifact.id, true));
                  if (k === 'file') replaceInput.current?.click();
                  if (k === 'delete') onDelete(artifact);
                }}
              >
                {hasFile && (
                  <Dropdown.Item id="downloadFile" textValue={t('Скачать файл')} className="sm:hidden"><Label>{t('Скачать файл')}</Label></Dropdown.Item>
                )}
                <Dropdown.Item id="file" textValue={hasFile ? t('Заменить файл') : t('Прикрепить файл')}>
                  <Label>{hasFile ? t('Заменить файл') : t('Прикрепить файл')}</Label>
                </Dropdown.Item>
                {(!hasFile || content.trim() !== '') && (
                  <Dropdown.Item id="download" textValue={t('Скачать .md')} className={hasFile ? '' : 'sm:hidden'}><Label>{t('Скачать .md')}</Label></Dropdown.Item>
                )}
                <Dropdown.Item id="copy" textValue={t('Скопировать markdown')}><Label>{t('Скопировать markdown')}</Label></Dropdown.Item>
                <Separator />
                <Dropdown.Item id="delete" textValue={t('Удалить')} variant="danger"><Label>{t('Удалить артефакт')}</Label></Dropdown.Item>
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>
          <Button isIconOnly variant="ghost" size="sm" aria-label={t('Закрыть')} onPress={onClose}>
            <X size={16} />
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-3 px-4 pt-4 md:px-5">
        <input
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            if (e.target.value.trim()) schedule({ title: e.target.value.trim() });
          }}
          maxLength={300}
          placeholder={t('Название')}
          className="w-full bg-transparent text-xl font-semibold tracking-tight outline-none placeholder:text-ink-3"
        />
        {related.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-ink-3">{t('Связи:')}</span>
            {related.map(({ link, other, outgoing }) => (
              <span key={link.id} className="group flex items-center gap-1 rounded-full bg-wash py-0.5 pr-1 pl-2.5 text-xs">
                <button type="button" onClick={() => onOpen(other!.id)} className="hover:underline">
                  {outgoing ? '→' : '←'} {other!.title}
                </button>
                <button
                  type="button"
                  aria-label={t('Удалить связь')}
                  onClick={() => actions.unlink.mutate(link.id, { onError: (e) => toastError(e) })}
                  className="flex size-4 items-center justify-center rounded-full text-ink-3 hover:bg-line hover:text-ink"
                >
                  <X size={10} />
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="flex gap-1 border-b border-line">
          {(hasFile ? (['file', 'text', 'preview'] as const) : (['text', 'preview'] as const)).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`-mb-px border-b-2 px-3 pb-2 text-[13px] ${tab === k ? 'border-ink font-medium' : 'border-transparent text-ink-2 hover:text-ink'}`}
            >
              {k === 'file' ? t('Файл') : k === 'text' ? (hasFile ? t('Заметки') : t('Текст')) : t('Просмотр')}
            </button>
          ))}
          {tab !== 'file' && <span className="num ml-auto self-center pb-2 text-xs text-ink-3">{t('{n} сл.', { n: words })}</span>}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {tab === 'file' && artifact.file ? (
          <ArtifactFilePane
            artifact={{ ...artifact, file: artifact.file }}
            onReplace={() => replaceInput.current?.click()}
            replacing={replacing}
          />
        ) : tab === 'text' ? (
          <CodeMirror
            value={content}
            onChange={(v) => {
              setContent(v);
              schedule({ content: v });
            }}
            extensions={extensions}
            basicSetup={{ lineNumbers: false, foldGutter: false, highlightActiveLine: false, highlightActiveLineGutter: false }}
            placeholder={hasFile ? t('Заметки к файлу в markdown…') : t('# Заголовок\n\nПишите в markdown…')}
            autoFocus={!content}
            height="100%"
            className="h-full"
          />
        ) : content.trim() ? (
          <div className="prose-md px-5 py-4 text-[15px]">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
          </div>
        ) : (
          <button type="button" onClick={() => setTab('text')} className="px-5 py-4 text-sm text-ink-3 hover:text-ink">
            {t('Пусто. Нажмите, чтобы начать писать…')}
          </button>
        )}
      </div>
    </aside>
  );
}

function SaveIndicator({ state }: { state: SaveState }) {
  const text =
    state.kind === 'saving' ? t('Сохранение…') : state.kind === 'dirty' ? t('Изменено') : state.kind === 'error' ? t('Не сохранено') : state.kind === 'saved' ? t('Сохранено · {time}', { time: time(state.at) }) : '';
  return (
    <span className={`flex items-center gap-1.5 text-xs ${state.kind === 'error' ? 'text-timer' : 'text-ink-3'}`}>
      {state.kind === 'saved' && <span className="size-1.5 rounded-full bg-ok" />}
      {text}
    </span>
  );
}
