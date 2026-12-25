import { Button, toast } from '@heroui/react';
import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import type { CreateMcpTokenResponse } from '../../api/types';
import { AppModal } from '../../components/AppModal';
import { t } from '../../i18n';
import { clientSnippet, type McpClient } from './scopes';

const CLIENTS: Array<{ id: McpClient; label: string; hint: string }> = [
  { id: 'claude-code', label: 'Claude Code', hint: t('Выполните команду в терминале.') },
  { id: 'cursor', label: 'Cursor', hint: t('Добавьте в файл ~/.cursor/mcp.json.') },
  { id: 'claude-desktop', label: 'Claude Desktop', hint: t('Добавьте в claude_desktop_config.json (Settings → Developer → Edit Config) и перезапустите приложение. Нужен Node.js.') },
  { id: 'curl', label: 'curl', hint: t('Проверка доступа: в ответе придёт список инструментов.') },
];

interface Props {
  created: CreateMcpTokenResponse | null;
  onClose: () => void;
}

export function TokenCreatedModal({ created, onClose }: Props) {
  const [tab, setTab] = useState<McpClient>('claude-code');
  const [copied, setCopied] = useState<'token' | 'snippet' | null>(null);

  if (!created) return null;

  const snippet = clientSnippet(tab, created.plainToken);
  const hint = CLIENTS.find((c) => c.id === tab)!.hint;

  const copy = async (kind: 'token' | 'snippet', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      toast.success(t('Скопировано'));
      setTimeout(() => setCopied((cur) => (cur === kind ? null : cur)), 2000);
    } catch {
      toast.danger(t('Не удалось скопировать'));
    }
  };

  return (
    <AppModal
      isOpen={!!created}
      onOpenChange={(open) => !open && onClose()}
      isDismissable={false}
      width={600}
      title={t('Токен «{name}» создан', { name: created.token.name })}
      subtitle={t('Сохраните токен сейчас — в целях безопасности он больше не будет показан.')}
      footer={<Button onPress={onClose}>{t('Готово')}</Button>}
    >
      <div className="rounded-lg border border-timer/30 bg-timer-soft px-3.5 py-2.5 text-[13px] text-ink">
        {t('Никому не передавайте этот токен: он даёт доступ к выбранным данным и операциям вашей учётной записи.')}
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-ink-2">{t('Секретный токен')}</span>
        <div className="flex items-center gap-2 rounded-lg border border-line bg-canvas p-2 pl-3">
          <code className="num min-w-0 flex-1 break-all text-[12px] text-ink">{created.plainToken}</code>
          <Button
            size="sm"
            variant="secondary"
            className="shrink-0"
            onPress={() => void copy('token', created.plainToken)}
          >
            {copied === 'token' ? <Check size={14} /> : <Copy size={14} />}
            {copied === 'token' ? t('Скопировано') : t('Копировать')}
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex flex-wrap rounded-lg border border-line bg-canvas p-0.5">
            {CLIENTS.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={tab === c.id}
                onClick={() => {
                  setTab(c.id);
                  setCopied(null);
                }}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors pointer-coarse:min-h-9 ${
                  tab === c.id ? 'bg-card text-ink shadow-xs' : 'text-ink-2 hover:text-ink'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
          <Button size="sm" variant="ghost" onPress={() => void copy('snippet', snippet)}>
            {copied === 'snippet' ? <Check size={14} /> : <Copy size={14} />}
            {t('Скопировать конфиг')}
          </Button>
        </div>
        <p className="text-xs text-ink-3">{hint}</p>
        <pre className="num overflow-x-auto rounded-lg border border-line bg-canvas p-3 text-[12px] leading-relaxed text-ink">
          <code>{snippet}</code>
        </pre>
      </div>
    </AppModal>
  );
}
