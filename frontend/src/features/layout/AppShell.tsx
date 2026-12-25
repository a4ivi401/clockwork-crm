import { Spinner } from '@heroui/react';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router';
import { api, onUnauthorized } from '../../api/client';
import { getLocale, hasSavedLocale, setLocale } from '../../i18n';
import { useMe } from '../../api/hooks';
import { keys } from '../../api/keys';
import { CommandPalette } from '../timer/CommandPalette';
import { TimerProvider } from '../timer/TimerProvider';
import { BottomNav, TopBar } from './TopBar';

/** Authenticated layout: top bar, timer context, ⌘K. Redirects to /login without a session. */
export function AppShell() {
  const { data: me, isPending } = useMe();
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();

  useEffect(
    () =>
      onUnauthorized(() => {
        qc.clear();
        qc.setQueryData(keys.me, null);
        // Remember where the user was heading (deep links, the OAuth consent page) to return after sign-in.
        navigate('/login', { replace: true, state: { from: window.location.pathname + window.location.search } });
      }),
    [qc, navigate],
  );

  // Language: a choice made on this device wins and is saved to the profile; otherwise follow the profile.
  useEffect(() => {
    if (!me || me.locale === getLocale()) return;
    if (hasSavedLocale()) void api.patch('/me', { locale: getLocale() }).then((u) => qc.setQueryData(keys.me, u), () => undefined);
    else setLocale(me.locale);
  }, [me, qc]);

  if (isPending) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Spinner size="sm" color="current" className="text-ink-3" />
      </div>
    );
  }
  if (!me) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;

  return (
    <TimerProvider>
      <TopBar />
      <main className="mx-auto max-w-[1440px] px-4 pt-5 pb-[calc(6rem+env(safe-area-inset-bottom))] md:px-6 md:pt-8 md:pb-16 lg:px-10">
        <Outlet />
      </main>
      <BottomNav />
      <CommandPalette />
    </TimerProvider>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3 md:mb-6 md:gap-4">
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] md:text-[26px]">{title}</h1>
        {subtitle && <div className="text-sm text-ink-2">{subtitle}</div>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}
