/** OAuth consent: Claude sends the browser here, the signed-in user picks what it may do. */
import { Button, Spinner } from '@heroui/react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { api, qs } from '../../api/client';
import type { McpScope, OAuthRequestInfo } from '../../api/types';
import { errorMessage, toastError } from '../../lib/errors';
import { t } from '../../i18n';
import { ScopePicker } from './ScopePicker';

export function ConsentPage() {
  const [search] = useSearchParams();
  const params = Object.fromEntries(search);
  const info = useQuery({
    queryKey: ['oauth-request', search.toString()],
    queryFn: () => api.get<OAuthRequestInfo>(`/oauth/request${qs(params)}`),
    retry: false,
  });
  const [picked, setPicked] = useState<McpScope[] | null>(null);
  const decide = useMutation({
    mutationFn: (scopes: McpScope[]) => api.post<{ redirectTo: string }>('/oauth/consent', { params, scopes }),
    onSuccess: ({ redirectTo }) => window.location.assign(redirectTo),
    onError: (e) => toastError(e, t('Не удалось подключить')),
  });

  if (info.isPending) return <Spinner size="sm" color="current" className="mx-auto block text-ink-3" />;
  if (info.isError) return <p className="mx-auto max-w-[520px] text-center text-sm text-timer">{errorMessage(info.error)}</p>;

  // Everything Claude asked for except deleting, which the user has to tick deliberately.
  const scopes = picked ?? info.data.requestedScopes.filter((s) => s !== 'time:delete');

  return (
    <div className="mx-auto flex max-w-[520px] flex-col gap-4 rounded-2xl border border-line bg-card p-5 sm:p-7">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-xl font-semibold tracking-tight">
          {t('Подключить «{name}»?', { name: info.data.clientName })}
        </h1>
        <p className="text-sm text-ink-2">
          {t('Приложение получит доступ к вашему Clockwork CRM. После ответа вы вернётесь на адрес {host}.', {
            host: info.data.redirectHost,
          })}
        </p>
      </div>
      <ScopePicker value={scopes} onChange={setPicked} />
      <p className="text-xs text-ink-3">{t('Отозвать доступ можно в любой момент на странице «MCP-подключения».')}</p>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" isDisabled={decide.isPending || decide.isSuccess} onPress={() => decide.mutate([])}>
          {t('Отклонить')}
        </Button>
        <Button
          isDisabled={scopes.length === 0 || decide.isSuccess}
          isPending={decide.isPending}
          onPress={() => decide.mutate(scopes)}
        >
          {t('Разрешить')}
        </Button>
      </div>
    </div>
  );
}
