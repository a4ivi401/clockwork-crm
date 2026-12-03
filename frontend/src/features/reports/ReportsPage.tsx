import { Button, Dropdown, Label, Separator } from '@heroui/react';
import { Download, FileSpreadsheet, MoreHorizontal, Plus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { exportDownloadUrl, useExportActions, useExports, useProjects } from '../../api/hooks';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/EmptyState';
import { SkeletonRows } from '../../components/Skeleton';
import { download } from '../../lib/download';
import { toastError } from '../../lib/errors';
import { dateTime, decimal2, dmy, money } from '../../lib/format';
import { PageHeader } from '../layout/AppShell';
import type { ExportRecord } from '../../api/types';
import { t } from '../../i18n';

/** Frame 06: saved reports; files are re-rendered from the stored snapshot. */
export function ReportsPage() {
  const [projectId, setProjectId] = useState('');
  const { data: projects = [] } = useProjects();
  const { data: list, isPending } = useExports(projectId || undefined);
  const actions = useExportActions();
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState<ExportRecord | null>(null);

  const totalUsd = (list ?? []).reduce((s, r) => s + r.totalUsd, 0);

  return (
    <>
      <PageHeader
        title={t('Отчёты')}
        subtitle={list && list.length > 0 ? <span>{t('{n} в истории · всего', { n: list.length })} <span className="num">{money(totalUsd)}</span></span> : undefined}
        actions={
          <Button onPress={() => navigate(`/reports/new${projectId ? `?projectId=${projectId}` : ''}`)} isDisabled={projects.length === 0}>
            <Plus size={15} /> {t('Новый отчёт')}
          </Button>
        }
      />
      <div className="mb-4">
        <select
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          className="h-10 rounded-[var(--radius)] border border-line bg-card px-3 text-[13px] outline-none focus:border-ink"
        >
          <option value="">{t('Все проекты')}</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </div>

      {isPending ? (
        <SkeletonRows rows={4} />
      ) : !list || list.length === 0 ? (
        <EmptyState
          className="pt-16"
          icon={<FileSpreadsheet size={20} />}
          title={t('Отчётов пока нет')}
          description={t('Сформируйте отчёт о выполненных работах за период — он сохранится здесь, и его можно будет скачать повторно в любой момент.')}
          actions={projects.length > 0 ? <Button onPress={() => navigate('/reports/new')}>{t('Сформировать отчёт')}</Button> : undefined}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-line bg-card">
          <div className="grid grid-cols-[64px_minmax(0,1.4fr)_minmax(0,1.2fr)_80px_110px_90px_150px_84px] gap-4 border-b border-line px-5 py-2.5 text-xs font-medium text-ink-3 max-lg:hidden">
            <span>№</span>
            <span>{t('Проект')}</span>
            <span>{t('Период')}</span>
            <span className="text-right">{t('Часы')}</span>
            <span className="text-right">{t('Сумма')}</span>
            <span className="text-right">{t('Курс')}</span>
            <span>{t('Создан')}</span>
            <span />
          </div>
          {list.map((r) => (
            <div
              key={r.id}
              className="group grid grid-cols-[64px_minmax(0,1.4fr)_minmax(0,1.2fr)_80px_110px_90px_150px_84px] items-center gap-4 border-b border-line px-5 py-3 last:border-0 hover:bg-[#FBFAF8] max-lg:grid-cols-[40px_minmax(0,1fr)_84px] max-lg:gap-3 max-lg:px-4"
            >
              <span className="num text-sm font-medium">{r.reportNumber}</span>
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-sm">
                  {r.projectName}
                  {!r.projectId && <span className="ml-1.5 text-xs text-ink-3">{t('(проект удалён)')}</span>}
                </span>
                <span className="num truncate text-xs text-ink-3 lg:hidden">
                  {dmy(r.periodFrom)} — {dmy(r.periodTo)} · {money(r.totalUsd)}
                </span>
              </span>
              <span className="num text-[13px] text-ink-2 max-lg:hidden">
                {dmy(r.periodFrom)} — {dmy(r.periodTo)}
              </span>
              <span className="num text-right text-[13px] max-lg:hidden">{decimal2(r.totalHours)}</span>
              <span className="num text-right text-[13px] max-lg:hidden">{money(r.totalUsd)}</span>
              <span className="num text-right text-[13px] text-ink-3 max-lg:hidden">{r.exchangeRate ?? '—'}</span>
              <span className="num text-xs text-ink-3 max-lg:hidden">{dateTime(r.createdAt)}</span>
              <div className="flex justify-end gap-1">
                <Button isIconOnly variant="ghost" size="sm" aria-label={t('Скачать')} onPress={() => download(exportDownloadUrl(r.id))}>
                  <Download size={15} />
                </Button>
                <Dropdown>
                  <Button isIconOnly variant="ghost" size="sm" aria-label={t('Действия')} className="opacity-50 group-hover:opacity-100 pointer-coarse:opacity-100">
                    <MoreHorizontal size={15} />
                  </Button>
                  <Dropdown.Popover placement="bottom end" className="min-w-52">
                    <Dropdown.Menu
                      onAction={(k) => {
                        if (k === 'again' && r.projectId) navigate(`/reports/new?projectId=${r.projectId}`);
                        if (k === 'delete') setDeleting(r);
                      }}
                    >
                      <Dropdown.Item id="again" textValue={t('Новый по проекту')} isDisabled={!r.projectId}>
                        <Label>{t('Новый отчёт по проекту')}</Label>
                      </Dropdown.Item>
                      <Separator />
                      <Dropdown.Item id="delete" textValue={t('Удалить')} variant="danger"><Label>{t('Удалить из истории')}</Label></Dropdown.Item>
                    </Dropdown.Menu>
                  </Dropdown.Popover>
                </Dropdown>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        isOpen={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={t('Удалить отчёт №{n}?', { n: deleting?.reportNumber ?? '' })}
        description={t('Запись исчезнет из истории. Записи времени не затрагиваются — отчёт можно сформировать заново.')}
        confirmLabel={t('Удалить')}
        onConfirm={() => (deleting ? actions.remove.mutateAsync(deleting.id).catch((e) => toastError(e)) : undefined)}
      />
    </>
  );
}
