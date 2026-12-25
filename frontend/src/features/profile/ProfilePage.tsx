import { Avatar, Button, Input, Label, TextArea, TextField, toast } from '@heroui/react';
import { Camera, KeyRound } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useAvatar, useChangePassword, useMcpTokens, useMe, useUpdateProfile } from '../../api/hooks';
import { tokenStatus } from '../mcp/scopes';
import { errorMessage, toastError } from '../../lib/errors';
import { initials, parseNumber } from '../../lib/format';
import { PageHeader } from '../layout/AppShell';
import { setLocale, t } from '../../i18n';
import { LanguageSwitch } from '../../components/LanguageSwitch';

/** Frame 07: avatar, name, rate, payment details (go into reports), password. */
export function ProfilePage() {
  const { data: me } = useMe();
  const update = useUpdateProfile();
  const avatar = useAvatar();
  const fileRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({ name: '', hourlyRate: '', paymentDetails: '' });

  useEffect(() => {
    if (me) setForm({ name: me.name, hourlyRate: String(me.hourlyRate), paymentDetails: me.paymentDetails });
  }, [me]);

  if (!me) return null;

  const rate = parseNumber(form.hourlyRate);
  const dirty = form.name !== me.name || rate !== me.hourlyRate || form.paymentDetails !== me.paymentDetails;
  const valid = rate !== null && rate >= 0;

  const save = () =>
    update.mutate(
      { name: form.name.trim(), hourlyRate: rate ?? undefined, paymentDetails: form.paymentDetails },
      { onSuccess: () => toast.success(t('Профиль сохранён')), onError: (e) => toastError(e, t('Не удалось сохранить профиль')) },
    );

  const onFile = (file: File) => {
    if (file.size > 5 * 1024 * 1024) return toastError(new Error(t('Файл больше 5 МБ')), t('Не удалось загрузить фото'));
    avatar.upload.mutate(file, { onError: (e) => toastError(e, t('Не удалось загрузить фото')) });
  };

  return (
    <div className="mx-auto max-w-[720px]">
      <PageHeader title={t('Профиль')} />
      <div className="flex flex-col gap-6">
        <Card title={t('Основное')}>
          <div className="flex flex-wrap items-center gap-4 sm:gap-5">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="group relative rounded-full"
              aria-label={t('Сменить фото')}
            >
              <Avatar className="size-20">
                {me.avatarUrl && <Avatar.Image src={me.avatarUrl} alt={me.name} />}
                <Avatar.Fallback className="bg-wash text-xl font-medium text-ink-2">{initials(me.name || me.login)}</Avatar.Fallback>
              </Avatar>
              <span className="absolute inset-0 flex items-center justify-center rounded-full bg-ink/40 text-white opacity-0 transition-opacity group-hover:opacity-100">
                <Camera size={18} />
              </span>
            </button>
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" isPending={avatar.upload.isPending} onPress={() => fileRef.current?.click()}>
                  {t('Загрузить фото')}
                </Button>
                {me.avatarUrl && (
                  <Button size="sm" variant="ghost" isPending={avatar.remove.isPending} onPress={() => avatar.remove.mutate(undefined, { onError: (e) => toastError(e) })}>
                    {t('Удалить')}
                  </Button>
                )}
              </div>
              <span className="text-xs text-ink-3">{t('PNG, JPG или WebP, до 5 МБ')}</span>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onFile(f);
                e.target.value = '';
              }}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField value={form.name} onChange={(name) => setForm((s) => ({ ...s, name }))}>
              <Label className="text-xs font-medium text-ink-2">{t('Имя (исполнитель в отчёте)')}</Label>
              <Input />
            </TextField>
            <TextField value={me.login} isReadOnly>
              <Label className="text-xs font-medium text-ink-2">{t('Логин')}</Label>
              <Input className="text-ink-3" />
            </TextField>
          </div>
        </Card>

        <Card title={t('Оплата')} description={t('Используется по умолчанию в новых проектах и отчётах.')}>
          <TextField value={form.hourlyRate} onChange={(hourlyRate) => setForm((s) => ({ ...s, hourlyRate }))} isInvalid={!valid}>
            <Label className="text-xs font-medium text-ink-2">{t('Ставка')}</Label>
            <div className="flex items-center gap-2">
              <Input inputMode="decimal" className="num w-36" />
              <span className="text-sm text-ink-2">{t('$ / час')}</span>
            </div>
          </TextField>
          <TextField value={form.paymentDetails} onChange={(paymentDetails) => setForm((s) => ({ ...s, paymentDetails }))}>
            <Label className="text-xs font-medium text-ink-2">{t('Реквизиты для оплаты (в отчёте)')}</Label>
            <TextArea rows={4} placeholder={t('IBAN, банк, ФОП…')} className="text-[13px]" />
          </TextField>
        </Card>

        <div className="flex justify-end">
          <Button className="max-sm:w-full" isDisabled={!dirty || !valid} isPending={update.isPending} onPress={save}>
            {t('Сохранить изменения')}
          </Button>
        </div>

        <Card title={t('Язык интерфейса')} description={t('Язык отчёта выбирается отдельно при каждом экспорте.')}>
          <LanguageSwitch
            onChange={(locale) =>
              update.mutate({ locale }, { onSuccess: () => setLocale(locale), onError: (e) => toastError(e) })
            }
          />
        </Card>

        <McpCard />

        <PasswordCard />
      </div>
    </div>
  );
}

function McpCard() {
  const { data: tokens = [] } = useMcpTokens();
  const navigate = useNavigate();
  const activeCount = tokens.filter((tk) => tokenStatus(tk) === 'active').length;

  return (
    <Card
      title={t('MCP-подключения')}
      description={t('Персональные токены для подключения Claude Desktop, Cursor и других ИИ-ассистентов.')}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm text-ink-2">
          <KeyRound size={16} className="text-ink-3" />
          <span>{t('Активных токенов: {n}', { n: activeCount })}</span>
        </div>
        <Button variant="secondary" onPress={() => navigate('/mcp')}>
          {t('Настроить MCP')}
        </Button>
      </div>
    </Card>
  );
}

function PasswordCard() {
  const change = useChangePassword();
  const [v, setV] = useState({ current: '', next: '', repeat: '' });
  const [error, setError] = useState<string | null>(null);
  const mismatch = v.repeat.length > 0 && v.next !== v.repeat;
  const short = v.next.length > 0 && v.next.length < 8;
  const valid = v.current && v.next.length >= 8 && v.next === v.repeat;

  const submit = () => {
    setError(null);
    change.mutate(
      { currentPassword: v.current, newPassword: v.next },
      {
        onSuccess: () => {
          setV({ current: '', next: '', repeat: '' });
          toast.success(t('Пароль изменён'));
        },
        onError: (e) => setError(errorMessage(e)),
      },
    );
  };

  return (
    <Card title={t('Пароль')}>
      <TextField type="password" value={v.current} onChange={(current) => setV((s) => ({ ...s, current }))} isInvalid={!!error}>
        <Label className="text-xs font-medium text-ink-2">{t('Текущий пароль')}</Label>
        <Input autoComplete="current-password" className="max-w-sm" />
      </TextField>
      {error && <p className="-mt-2 text-[13px] text-timer">{error}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField type="password" value={v.next} onChange={(next) => setV((s) => ({ ...s, next }))} isInvalid={short}>
          <Label className="text-xs font-medium text-ink-2">{t('Новый пароль')}</Label>
          <Input autoComplete="new-password" />
          <span className={`text-xs ${short ? 'text-timer' : 'text-ink-3'}`}>{t('Не короче 8 символов')}</span>
        </TextField>
        <TextField type="password" value={v.repeat} onChange={(repeat) => setV((s) => ({ ...s, repeat }))} isInvalid={mismatch}>
          <Label className="text-xs font-medium text-ink-2">{t('Повторите')}</Label>
          <Input autoComplete="new-password" />
          {mismatch && <span className="text-xs text-timer">{t('Пароли не совпадают')}</span>}
        </TextField>
      </div>
      <div>
        <Button variant="secondary" isDisabled={!valid} isPending={change.isPending} onPress={submit}>
          {t('Сменить пароль')}
        </Button>
      </div>
    </Card>
  );
}

function Card({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-xl border border-line bg-card p-4 sm:p-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {description && <p className="text-[13px] text-ink-3">{description}</p>}
      </div>
      {children}
    </section>
  );
}
