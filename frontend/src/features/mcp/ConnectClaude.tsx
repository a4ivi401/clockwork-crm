import { Button, toast } from '@heroui/react';
import { Copy } from 'lucide-react';
import { t } from '../../i18n';
import { mcpEndpointUrl } from './scopes';

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(t('Скопировано'));
  } catch {
    toast.danger(t('Не удалось скопировать'));
  }
}

function Line({ value }: { value: string }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-line bg-canvas p-2 pl-3">
      <code className="num min-w-0 flex-1 break-all text-[13px] text-ink">{value}</code>
      <Button isIconOnly size="sm" variant="secondary" aria-label={t('Копировать')} onPress={() => void copy(value)}>
        <Copy size={14} />
      </Button>
    </div>
  );
}

/** Sign-in based setup: no token to create or paste. */
export function ConnectClaude() {
  const url = mcpEndpointUrl();
  return (
    <section className="flex flex-col gap-4 rounded-xl border border-line bg-card p-4 sm:p-5">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-[15px] font-semibold">{t('Подключить Claude')}</h2>
        <p className="text-[13px] text-ink-3">
          {t('Токен не нужен: Claude откроет эту CRM, вы войдёте и разрешите доступ.')}
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] text-ink-2">
          {t('Claude в браузере, на компьютере и телефоне: Settings → Connectors → Add custom connector, вставьте адрес.')}
        </span>
        <Line value={url} />
        {!url.startsWith('https://') && (
          <span className="text-xs text-timer">{t('Для этого нужен публичный HTTPS-адрес: с локального Claude не достучится.')}</span>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] text-ink-2">{t('Claude Code: добавьте сервер и выполните /mcp, чтобы войти.')}</span>
        <Line value={`claude mcp add --transport http clockwork-crm ${url}`} />
      </div>
    </section>
  );
}
