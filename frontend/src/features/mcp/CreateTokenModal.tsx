import { Button, Input, Label, TextField } from '@heroui/react';
import { useState } from 'react';
import { useMcpTokenActions } from '../../api/hooks';
import type { CreateMcpTokenResponse, McpScope } from '../../api/types';
import { AppModal } from '../../components/AppModal';
import { toastError } from '../../lib/errors';
import { t } from '../../i18n';
import { ScopePicker } from './ScopePicker';
import { SCOPE_PRESETS } from './scopes';

interface Props {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (res: CreateMcpTokenResponse) => void;
}

const EXPIRY_OPTIONS = [
  { value: 'never', label: t('Бессрочно') },
  { value: '30', label: t('30 дней') },
  { value: '90', label: t('90 дней') },
  { value: '365', label: t('1 год') },
  { value: 'custom', label: t('Свой срок…') },
] as const;

export function CreateTokenModal({ isOpen, onOpenChange, onCreated }: Props) {
  const { create } = useMcpTokenActions();
  const [name, setName] = useState('');
  const [scopes, setScopes] = useState<McpScope[]>(['read', 'time:write', 'reports:write']);
  const [expiry, setExpiry] = useState<string>('90');
  const [customDays, setCustomDays] = useState('14');

  const reset = () => {
    setName('');
    setScopes(['read', 'time:write', 'reports:write']);
    setExpiry('90');
    setCustomDays('14');
  };

  const close = (open: boolean) => {
    if (!open) reset();
    onOpenChange(open);
  };

  const parsedCustom = Number(customDays);
  const customValid = expiry !== 'custom' || (Number.isInteger(parsedCustom) && parsedCustom >= 1 && parsedCustom <= 3650);
  const valid = name.trim().length > 0 && scopes.length > 0 && customValid;

  const submit = () => {
    if (!valid) return;
    const expiresInDays =
      expiry === 'never' ? null : expiry === 'custom' ? parsedCustom : Number(expiry);
    create.mutate(
      { name: name.trim(), scopes, expiresInDays },
      {
        onSuccess: (res) => {
          close(false);
          onCreated(res);
        },
        onError: (e) => toastError(e, t('Не удалось создать токен')),
      },
    );
  };

  return (
    <AppModal
      isOpen={isOpen}
      onOpenChange={close}
      isDismissable={false}
      width={560}
      title={t('Новый MCP-токен')}
      subtitle={t('Создайте токен доступа для подключения Claude Desktop, Cursor или другого MCP-клиента.')}
      footer={
        <>
          <Button variant="secondary" onPress={() => close(false)}>
            {t('Отмена')}
          </Button>
          <Button isDisabled={!valid} isPending={create.isPending} onPress={submit}>
            {t('Создать токен')}
          </Button>
        </>
      }
    >
      <TextField value={name} onChange={setName} autoFocus>
        <Label className="text-xs font-medium text-ink-2">{t('Название')}</Label>
        <Input
          placeholder={t('Например, Claude Desktop')}
          maxLength={100}
          onKeyDown={(e) => e.key === 'Enter' && valid && submit()}
        />
      </TextField>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium text-ink-2">{t('Права доступа')}</span>
          <div className="flex flex-wrap gap-1.5">
            {SCOPE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setScopes([...preset.scopes])}
                className="rounded-md border border-line bg-canvas px-2 py-1 text-[11px] text-ink-2 transition-colors hover:border-ink-3 hover:text-ink"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <ScopePicker value={scopes} onChange={setScopes} />
        {scopes.length === 0 && <span className="text-xs text-timer">{t('Выберите хотя бы одно право')}</span>}
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="mcp-token-expiry" className="text-xs font-medium text-ink-2">
          {t('Срок действия')}
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <select
            id="mcp-token-expiry"
            value={expiry}
            onChange={(e) => setExpiry(e.target.value)}
            className="h-10 rounded-[var(--radius)] border border-line bg-card px-3 text-[13px] outline-none focus:border-ink"
          >
            {EXPIRY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          {expiry === 'custom' && (
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={3650}
                value={customDays}
                onChange={(e) => setCustomDays(e.target.value)}
                className={`num h-10 w-24 rounded-[var(--radius)] border bg-card px-3 text-[13px] outline-none focus:border-ink ${
                  customValid ? 'border-line' : 'border-timer'
                }`}
              />
              <span className="text-[13px] text-ink-2">{t('дн.')}</span>
            </div>
          )}
        </div>
        {!customValid && <span className="text-xs text-timer">{t('От 1 до 3650 дней')}</span>}
      </div>
    </AppModal>
  );
}
