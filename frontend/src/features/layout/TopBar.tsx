import { Avatar, Dropdown, Label, Separator } from '@heroui/react';
import { Clock, FileSpreadsheet, FolderKanban, Search } from 'lucide-react';
import { NavLink, useNavigate } from 'react-router';
import { useLogout, useMe } from '../../api/hooks';
import { initials } from '../../lib/format';
import { TimerPill } from '../timer/TimerPill';
import { useTimerContext } from '../timer/TimerProvider';
import { t } from '../../i18n';

const NAV = [
  { to: '/projects', label: t('Проекты'), icon: FolderKanban },
  { to: '/time', label: t('Время'), icon: Clock },
  { to: '/reports', label: t('Отчёты'), icon: FileSpreadsheet },
];

export function TopBar() {
  const { data: me } = useMe();
  const logout = useLogout();
  const navigate = useNavigate();

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-canvas/95 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-3 px-4 sm:gap-8 md:h-16 md:px-6 lg:px-10">
        <NavLink to="/projects" className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
          <span className="flex size-6 items-center justify-center rounded-md bg-ink">
            <span className="size-2 rounded-full bg-timer" />
          </span>
          Clockwork
        </NavLink>
        <nav className="flex items-center gap-1 max-md:hidden">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              className={({ isActive }) =>
                `rounded-lg px-3 py-1.5 text-sm transition-colors ${isActive ? 'bg-wash font-medium text-ink' : 'text-ink-2 hover:text-ink'}`
              }
            >
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex min-w-0 items-center gap-2 sm:gap-4">
          <TimerPill />
          <Dropdown>
            <Dropdown.Trigger aria-label={t('Профиль')} className="shrink-0 cursor-pointer rounded-full outline-offset-2">
              <Avatar size="sm" className="size-8">
                {me?.avatarUrl && <Avatar.Image src={me.avatarUrl} alt={me.name} />}
                <Avatar.Fallback className="bg-wash text-xs font-medium text-ink-2">{initials(me?.name || me?.login || '')}</Avatar.Fallback>
              </Avatar>
            </Dropdown.Trigger>
            <Dropdown.Popover placement="bottom end" className="min-w-52">
              <div className="flex flex-col px-3 pt-2.5 pb-2">
                <span className="text-sm font-medium">{me?.name || me?.login}</span>
                <span className="text-xs text-ink-3">@{me?.login}</span>
              </div>
              <Separator />
              <Dropdown.Menu
                onAction={(key) => {
                  if (key === 'profile') navigate('/profile');
                  if (key === 'mcp') navigate('/mcp');
                  if (key === 'logout') logout.mutate(undefined, { onSettled: () => navigate('/login') });
                }}
              >
                <Dropdown.Item id="profile" textValue={t('Профиль')}>
                  <Label>{t('Профиль')}</Label>
                </Dropdown.Item>
                <Dropdown.Item id="mcp" textValue={t('MCP-подключения')}>
                  <Label>{t('MCP-подключения')}</Label>
                </Dropdown.Item>
                <Dropdown.Item id="logout" textValue={t('Выйти')} variant="danger">
                  <Label>{t('Выйти')}</Label>
                </Dropdown.Item>
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>
        </div>
      </div>
    </header>
  );
}

/** Phone navigation: sections and the quick switcher in a bottom tab bar (thumb reach). */
export function BottomNav() {
  const { setPaletteOpen } = useTimerContext();
  const item = 'flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] transition-colors';
  return (
    <nav
      aria-label={t('Навигация')}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-canvas/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <div className="flex h-16 items-stretch px-2">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} className={({ isActive }) => `${item} ${isActive ? 'font-medium text-ink' : 'text-ink-3'}`}>
            <n.icon size={20} strokeWidth={1.75} />
            {n.label}
          </NavLink>
        ))}
        <button type="button" onClick={() => setPaletteOpen(true)} className={`${item} text-ink-3 active:text-ink`}>
          <Search size={20} strokeWidth={1.75} />
          {t('Поиск')}
        </button>
      </div>
    </nav>
  );
}
