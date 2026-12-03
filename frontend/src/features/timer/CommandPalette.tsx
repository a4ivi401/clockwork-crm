import { Modal } from '@heroui/react';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, FileText, Folder, Search } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { api, qs } from '../../api/client';
import { clock } from '../../lib/format';
import { useTimerContext } from './TimerProvider';
import { t } from '../../i18n';

interface SearchResult {
  subtasks: Array<{ id: string; title: string; isDone: boolean; taskId: string; taskTitle: string; stageName: string; projectName: string; projectColor: string; trackedSeconds: number }>;
  projects: Array<{ id: string; name: string; clientName: string; color: string }>;
  artifacts: Array<{ id: string; title: string; taskId: string; taskTitle: string; projectName: string }>;
}

type Item =
  | { kind: 'subtask'; id: string; data: SearchResult['subtasks'][number] }
  | { kind: 'project'; id: string; data: SearchResult['projects'][number] }
  | { kind: 'artifact'; id: string; data: SearchResult['artifacts'][number] };

/** ⌘K / Ctrl+K quick switcher: find a subtask and start the timer, or jump to a project/artifact. */
export function CommandPalette() {
  const { paletteOpen, setPaletteOpen, start, isRunning } = useTimerContext();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query.trim());
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen(!paletteOpen);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paletteOpen, setPaletteOpen]);

  useEffect(() => {
    if (paletteOpen) {
      setQuery('');
      setActive(0);
    }
  }, [paletteOpen]);

  const { data } = useQuery({
    queryKey: ['search', deferred],
    queryFn: () => api.get<SearchResult>(`/search${qs({ q: deferred })}`),
    enabled: paletteOpen,
    placeholderData: (prev) => prev,
  });

  const items = useMemo<Item[]>(
    () => [
      ...(data?.subtasks ?? []).map((d) => ({ kind: 'subtask' as const, id: d.id, data: d })),
      ...(data?.projects ?? []).map((d) => ({ kind: 'project' as const, id: d.id, data: d })),
      ...(data?.artifacts ?? []).map((d) => ({ kind: 'artifact' as const, id: d.id, data: d })),
    ],
    [data],
  );
  useEffect(() => setActive(0), [deferred]);

  const choose = (item: Item | undefined, open: boolean) => {
    if (!item) return;
    setPaletteOpen(false);
    if (item.kind === 'subtask') {
      if (open) navigate(`/tasks/${item.data.taskId}`);
      else if (!isRunning(item.id)) void start(item.id);
    } else if (item.kind === 'project') navigate(`/projects/${item.id}`);
    else navigate(`/tasks/${item.data.taskId}?artifact=${item.id}`);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(items.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(items[active], e.metaKey || e.ctrlKey);
    }
  };

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const row = (item: Item, content: React.ReactNode) => {
    const i = items.indexOf(item);
    return (
      <div
        key={`${item.kind}-${item.id}`}
        data-index={i}
        role="option"
        aria-selected={i === active}
        onMouseMove={() => setActive(i)}
        onClick={(e) => choose(item, e.metaKey || e.ctrlKey)}
        className={`flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2.5 ${i === active ? 'bg-wash' : ''}`}
      >
        {content}
      </div>
    );
  };

  const subs = items.filter((i) => i.kind === 'subtask');
  const nav = items.filter((i) => i.kind !== 'subtask');

  return (
    <Modal.Backdrop isOpen={paletteOpen} onOpenChange={setPaletteOpen} className="bg-ink/35">
      <Modal.Container placement="top" className="px-2 pt-[max(12px,env(safe-area-inset-top))] sm:px-4 sm:pt-[14vh]">
        <Modal.Dialog aria-label={t('Быстрый переход')} className="w-full max-w-[600px] overflow-hidden rounded-[14px] p-0">
          <div className="flex items-center gap-3 border-b border-line px-[18px] py-4">
            <Search size={18} className="text-ink-3" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={t('Подзадача, проект или артефакт…')}
              className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-ink-3"
            />
            <kbd className="num rounded border border-line px-1.5 text-[11px] text-ink-3 pointer-coarse:hidden">esc</kbd>
            <button type="button" onClick={() => setPaletteOpen(false)} className="text-sm text-ink-2 pointer-fine:hidden">{t('Отмена')}</button>
          </div>
          <div ref={listRef} role="listbox" className="flex max-h-[min(420px,calc(100dvh-180px))] flex-col gap-0.5 overflow-y-auto p-2">
            {subs.length > 0 && (
              <div className="px-2.5 pt-1 pb-1.5 text-[11px] font-semibold tracking-wide text-ink-3">
                {deferred ? t('ПОДЗАДАЧИ — ЗАПУСТИТЬ ТАЙМЕР') : t('НЕДАВНИЕ ПОДЗАДАЧИ')}
              </div>
            )}
            {subs.map((item) =>
              item.kind === 'subtask'
                ? row(
                    item,
                    <>
                      <span className="size-2 shrink-0 rounded-full" style={{ background: item.data.projectColor }} />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className={`truncate text-sm font-medium ${item.data.isDone ? 'text-ink-3 line-through' : ''}`}>
                          {item.data.title}
                        </span>
                        <span className="truncate text-xs text-ink-3">
                          {item.data.projectName} · {item.data.taskTitle}
                        </span>
                      </span>
                      <span className={`num text-xs ${isRunning(item.id) ? 'text-timer' : 'text-ink-3'}`}>
                        {clock(item.data.trackedSeconds)}
                      </span>
                      <button
                        type="button"
                        aria-label={t('Открыть задачу')}
                        onClick={(e) => {
                          e.stopPropagation();
                          choose(item, true);
                        }}
                        className="-my-1 flex size-9 shrink-0 items-center justify-center rounded-lg text-ink-3 active:bg-line pointer-fine:hidden"
                      >
                        <ArrowUpRight size={16} />
                      </button>
                      {items.indexOf(item) === active && (
                        <span className="flex items-center gap-1.5 text-xs text-ink-2 pointer-coarse:hidden">
                          {isRunning(item.id) ? t('Идёт сейчас') : t('Запустить')}
                          <kbd className="num rounded border border-line px-1.5 text-[11px] text-ink-3">↵</kbd>
                        </span>
                      )}
                    </>,
                  )
                : null,
            )}
            {nav.length > 0 && <div className="px-2.5 pt-3 pb-1.5 text-[11px] font-semibold tracking-wide text-ink-3">{t('НАВИГАЦИЯ')}</div>}
            {nav.map((item) =>
              row(
                item,
                item.kind === 'project' ? (
                  <>
                    <Folder size={15} className="text-ink-3" />
                    <span className="text-[13px]">{t('Проект: {name}', { name: item.data.name })}</span>
                    <span className="text-xs text-ink-3">{item.data.clientName}</span>
                  </>
                ) : item.kind === 'artifact' ? (
                  <>
                    <FileText size={15} className="text-ink-3" />
                    <span className="text-[13px]">{t('Артефакт: {name}', { name: item.data.title })}</span>
                    <span className="truncate text-xs text-ink-3">{item.data.taskTitle}</span>
                  </>
                ) : null,
              ),
            )}
            {items.length === 0 && (
              <div className="px-3 py-8 text-center text-sm text-ink-3">
                {deferred ? t('Ничего не найдено') : t('Создайте проект и подзадачи — они появятся здесь')}
              </div>
            )}
          </div>
          <div className="flex gap-4 border-t border-line bg-[#FAF9F7] px-4 py-2.5 text-xs text-ink-3 pointer-coarse:hidden">
            <span><span className="num text-ink-2">↑↓</span> {t('выбрать')}</span>
            <span><span className="num text-ink-2">↵</span> {t('запустить таймер')}</span>
            <span><span className="num text-ink-2">⌘↵</span> {t('открыть задачу')}</span>
          </div>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
