import { Button, toast } from '@heroui/react';
import { Check, ChevronDown, ChevronUp, Copy, KeyRound, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useMcpTokenActions, useMcpTokens } from '../../api/hooks';
import type { CreateMcpTokenResponse, McpToken } from '../../api/types';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/EmptyState';
import { SkeletonRows } from '../../components/Skeleton';
import { toastError } from '../../lib/errors';
import { dateTime, dmy, relativeTime } from '../../lib/format';
import { t } from '../../i18n';
import { PageHeader } from '../layout/AppShell';
import { ConnectClaude } from './ConnectClaude';
import { CreateTokenModal } from './CreateTokenModal';
import { TokenCreatedModal } from './TokenCreatedModal';
import { mcpEndpointUrl, SCOPE_LIST, tokenStatus, type TokenStatus } from './scopes';

const STATUS_STYLE: Record<TokenStatus, string> = {
  active: 'bg-ok-soft text-ok',
  expired: 'bg-wash text-ink-2',
  revoked: 'bg-timer-soft text-timer',
};

const STATUS_LABEL: Record<TokenStatus, string> = {
  active: t('Активен'),
  expired: t('Истёк'),
  revoked: t('Отозван'),
};

/** Manage MCP personal access tokens and copy client setup snippets. */
export function McpPage() {
  const { data: tokens, isPending } = useMcpTokens();
  const actions = useMcpTokenActions();
  const [createOpen, setCreateOpen] = useState(false);
  const [created, setCreated] = useState<CreateMcpTokenResponse | null>(null);
  const [revoking, setRevoking] = useState<McpToken | null>(null);
  const [deleting, setDeleting] = useState<McpToken | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);

  const endpoint = mcpEndpointUrl();
  const activeCount = (tokens ?? []).filter((tk) => tokenStatus(tk) === 'active').length;

  const copyEndpoint = async () => {
    try {
      await navigator.clipboard.writeText(endpoint);
      setCopiedUrl(true);
      toast.success(t('Скопировано'));
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      toast.danger(t('Не удалось скопировать'));
    }
  };

  return (
    <div className="mx-auto max-w-[920px]">
      <PageHeader
        title={t('MCP-подключения')}
        subtitle={
          tokens && tokens.length > 0
            ? t('Активных токенов: {n}', { n: activeCount })
            : t('Подключите ИИ-ассистент к проектам, таймеру, времени и отчётам.')
        }
        actions={
          <Button onPress={() => setCreateOpen(true)}>
            <Plus size={15} /> {t('Добавить токен')}
          </Button>
        }
      />

      <div className="flex flex-col gap-6">
        <ConnectClaude />

        <section className="flex flex-col gap-3 rounded-xl border border-line bg-card p-4 sm:p-5">
          <div className="flex flex-col gap-0.5">
            <h2 className="text-[15px] font-semibold">{t('Другие клиенты: по токену')}</h2>
            <p className="text-[13px] text-ink-3">
              {t('Используйте Streamable HTTP и заголовок Authorization: Bearer с созданным токеном.')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-canvas p-2 pl-3">
            <code className="num min-w-0 flex-1 break-all text-[13px] text-ink">{endpoint}</code>
            <Button size="sm" variant="secondary" className="shrink-0" onPress={() => void copyEndpoint()}>
              {copiedUrl ? <Check size={14} /> : <Copy size={14} />}
              {copiedUrl ? t('Скопировано') : t('Копировать')}
            </Button>
          </div>
        </section>

        {isPending ? (
          <SkeletonRows rows={3} />
        ) : !tokens || tokens.length === 0 ? (
          <EmptyState
            className="rounded-xl border border-line bg-card py-14"
            icon={<KeyRound size={20} />}
            title={t('Токенов пока нет')}
            description={t('Создайте токен доступа, чтобы Claude Desktop, Cursor или другой MCP-клиент мог работать с Clockwork CRM от вашего имени.')}
            actions={<Button onPress={() => setCreateOpen(true)}>{t('Добавить токен')}</Button>}
          />
        ) : (
          <div className="overflow-hidden rounded-xl border border-line bg-card">
            <div className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1.3fr)_100px_130px_110px_150px] gap-4 border-b border-line px-5 py-2.5 text-xs font-medium text-ink-3 max-lg:hidden">
              <span>{t('Токен')}</span>
              <span>{t('Права')}</span>
              <span>{t('Статус')}</span>
              <span>{t('Последний вызов')}</span>
              <span>{t('Истекает')}</span>
              <span className="text-right">{t('Действия')}</span>
            </div>
            {tokens.map((tk) => {
              const status = tokenStatus(tk);
              return (
                <div
                  key={tk.id}
                  className="flex flex-col gap-3 border-b border-line px-4 py-3.5 last:border-0 hover:bg-[#FBFAF8] lg:grid lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1.3fr)_100px_130px_110px_150px] lg:items-center lg:gap-4 lg:px-5"
                >
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium">{tk.name}</span>
                      <span className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium lg:hidden ${STATUS_STYLE[status]}`}>
                        {STATUS_LABEL[status]}
                      </span>
                    </div>
                    <span className="num text-xs text-ink-3">{tk.tokenPrefix === 'OAuth' ? t('Вход через OAuth') : `${tk.tokenPrefix}…`}</span>
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {tk.scopes.map((s) => (
                      <span key={s} className="num rounded bg-wash px-1.5 py-0.5 text-[11px] text-ink-2">
                        {s}
                      </span>
                    ))}
                  </div>

                  <div className="max-lg:hidden">
                    <span className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLE[status]}`}>
                      {STATUS_LABEL[status]}
                    </span>
                  </div>

                  <span
                    className="num text-xs text-ink-2 max-lg:hidden"
                    title={tk.lastUsedAt ? dateTime(tk.lastUsedAt) : undefined}
                  >
                    {tk.lastUsedAt ? relativeTime(tk.lastUsedAt) : '—'}
                  </span>

                  <span className="num text-xs text-ink-2 max-lg:hidden">
                    {tk.expiresAt ? dmy(tk.expiresAt) : t('Бессрочно')}
                  </span>

                  <div className="flex flex-wrap items-center justify-between gap-2 lg:justify-end">
                    <span className="num text-xs text-ink-3 lg:hidden">
                      {tk.lastUsedAt ? `${t('Вызов')}: ${relativeTime(tk.lastUsedAt)}` : t('Не использовался')}
                      {' · '}
                      {tk.expiresAt ? dmy(tk.expiresAt) : t('Бессрочно')}
                    </span>
                    <div className="flex items-center gap-1">
                      {status === 'active' && (
                        <Button size="sm" variant="secondary" onPress={() => setRevoking(tk)}>
                          {t('Отозвать')}
                        </Button>
                      )}
                      <Button
                        isIconOnly
                        size="sm"
                        variant="ghost"
                        aria-label={t('Удалить')}
                        onPress={() => setDeleting(tk)}
                        className="text-ink-3 hover:text-timer"
                      >
                        <Trash2 size={15} />
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <section className="overflow-hidden rounded-xl border border-line bg-card">
          <button
            type="button"
            onClick={() => setToolsOpen((v) => !v)}
            className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[#FBFAF8] sm:px-5"
          >
            <div className="flex flex-col gap-0.5">
              <span className="text-[15px] font-semibold">{t('Доступные MCP-инструменты')}</span>
              <span className="text-[13px] text-ink-3">{t('Набор инструментов зависит от прав выбранного токена.')}</span>
            </div>
            {toolsOpen ? <ChevronUp size={18} className="shrink-0 text-ink-3" /> : <ChevronDown size={18} className="shrink-0 text-ink-3" />}
          </button>
          {toolsOpen && (
            <div className="divide-y divide-line border-t border-line">
              {SCOPE_LIST.map((scope) => (
                <div key={scope.id} className="flex flex-col gap-2 px-4 py-3.5 sm:px-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`text-sm font-medium ${scope.danger ? 'text-timer' : 'text-ink'}`}>{scope.label}</span>
                    <span className="num rounded bg-wash px-1.5 py-0.5 text-[11px] text-ink-2">{scope.id}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {scope.tools.map((tool) => (
                      <code key={tool} className="num rounded border border-line bg-canvas px-2 py-0.5 text-[11px] text-ink-2">
                        {tool}
                      </code>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <CreateTokenModal
        isOpen={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={(res) => setCreated(res)}
      />

      <TokenCreatedModal created={created} onClose={() => setCreated(null)} />

      <ConfirmDialog
        isOpen={!!revoking}
        onOpenChange={(o) => !o && setRevoking(null)}
        title={t('Отозвать токен «{name}»?', { name: revoking?.name ?? '' })}
        description={t('Подключённые клиенты с этим токеном сразу потеряют доступ. Токен останется в истории как отозванный.')}
        confirmLabel={t('Отозвать')}
        onConfirm={() =>
          revoking
            ? actions.revoke
                .mutateAsync(revoking.id)
                .then(() => toast.success(t('Токен отозван')))
                .catch((e) => toastError(e, t('Не удалось отозвать токен')))
            : undefined
        }
      />

      <ConfirmDialog
        isOpen={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={t('Удалить токен «{name}»?', { name: deleting?.name ?? '' })}
        description={t('Запись исчезнет из списка навсегда. Если токен был активен, доступ по нему немедленно прекратится.')}
        confirmLabel={t('Удалить')}
        onConfirm={() =>
          deleting
            ? actions.remove
                .mutateAsync(deleting.id)
                .then(() => toast.success(t('Токен удалён')))
                .catch((e) => toastError(e, t('Не удалось удалить токен')))
            : undefined
        }
      />
    </div>
  );
}
