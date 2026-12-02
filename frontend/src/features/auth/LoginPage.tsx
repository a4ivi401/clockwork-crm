import { Button, Input, Label, TextField } from '@heroui/react';
import { Lock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { ApiError } from '../../api/client';
import { useLogin, useMe } from '../../api/hooks';
import { errorMessage } from '../../lib/errors';
import { setLocale, t } from '../../i18n';
import { LanguageSwitch } from '../../components/LanguageSwitch';

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export function LoginPage() {
  const { data: me } = useMe();
  const login = useLogin();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/projects';

  const [form, setForm] = useState({ login: '', password: '' });
  const [error, setError] = useState<string | null>(null);
  const [lockedUntil, setLockedUntil] = useState<number | null>(null);
  const [left, setLeft] = useState(0);

  useEffect(() => {
    if (!lockedUntil) return;
    const tick = () => {
      const s = Math.max(0, Math.ceil((lockedUntil - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) setLockedUntil(null);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [lockedUntil]);

  if (me) return <Navigate to={from} replace />;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (lockedUntil) return;
    setError(null);
    login.mutate(form, {
      onSuccess: () => navigate(from, { replace: true }),
      onError: (err) => {
        if (err instanceof ApiError && err.status === 429 && err.retryAfterSec) {
          setLockedUntil(Date.now() + err.retryAfterSec * 1000);
        } else {
          setError(errorMessage(err));
        }
      },
    });
  };

  const locked = !!lockedUntil;

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="flex w-full max-w-[400px] flex-col gap-7">
        <div className="flex items-center justify-center gap-2.5 text-lg font-semibold tracking-tight">
          <span className="flex size-7 items-center justify-center rounded-lg bg-ink">
            <span className="size-2.5 rounded-full bg-timer" />
          </span>
          Clockwork
        </div>
        <form onSubmit={submit} className="flex flex-col gap-5 rounded-2xl border border-line bg-card p-8">
          <div className="flex flex-col gap-1.5">
            <h1 className="text-xl font-semibold tracking-tight">{t('Вход')}</h1>
            <p className="text-sm text-ink-2">{t('Учётные записи выдаёт администратор')}</p>
          </div>

          {locked && (
            <div role="alert" className="flex gap-3 rounded-xl bg-timer-soft p-3.5">
              <Lock size={16} className="mt-0.5 shrink-0 text-timer" />
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">{t('Слишком много попыток')}</span>
                <span className="text-[13px] text-ink-2">
                  {t('Вход заблокирован. Повторите через')} <span className="num font-medium text-ink">{fmt(left)}</span>
                </span>
              </div>
            </div>
          )}

          <TextField value={form.login} onChange={(v) => setForm((f) => ({ ...f, login: v }))} isDisabled={locked} autoFocus>
            <Label className="text-[13px] font-medium">{t('Логин')}</Label>
            <Input autoComplete="username" className="h-10" />
          </TextField>
          <TextField
            type="password"
            value={form.password}
            onChange={(v) => setForm((f) => ({ ...f, password: v }))}
            isDisabled={locked}
            isInvalid={!!error}
          >
            <Label className="text-[13px] font-medium">{t('Пароль')}</Label>
            <Input autoComplete="current-password" className="h-10" />
          </TextField>
          {error && <p className="-mt-2 text-[13px] text-timer">{error}</p>}

          <Button type="submit" className="h-10 w-full" isPending={login.isPending} isDisabled={locked || !form.login || !form.password}>
            {t('Войти')}
          </Button>
        </form>
        <p className="text-center text-xs text-ink-3">{t('Нет доступа? Обратитесь к администратору.')}</p>
        <div className="flex justify-center">
          <LanguageSwitch compact onChange={setLocale} />
        </div>
      </div>
    </div>
  );
}
