import { Avatar, Dropdown, Label, Separator } from '@heroui/react';
import { NavLink, useNavigate } from 'react-router';
import { useLogout, useMe } from '../../api/hooks';
import { initials } from '../../lib/format';
import { TimerPill } from '../timer/TimerPill';
import { t } from '../../i18n';

const NAV = [
  { to: '/projects', label: t('Проекты') },
  { to: '/time', label: t('Время') },
  { to: '/reports', label: t('Отчёты') },
];

export function TopBar() {
  const { data: me } = useMe();
  const logout = useLogout();
  const navigate = useNavigate();

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-canvas/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-8 px-6 lg:px-10">
        <NavLink to="/projects" className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
          <span className="flex size-6 items-center justify-center rounded-md bg-ink">
            <span className="size-2 rounded-full bg-timer" />
          </span>
          Clockwork
        </NavLink>
        <nav className="flex items-center gap-1">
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
        <div className="ml-auto flex items-center gap-4">
          <TimerPill />
          <Dropdown>
            <Dropdown.Trigger aria-label={t('Профиль')} className="cursor-pointer rounded-full outline-offset-2">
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
                  if (key === 'logout') logout.mutate(undefined, { onSettled: () => navigate('/login') });
                }}
              >
                <Dropdown.Item id="profile" textValue={t('Профиль')}>
                  <Label>{t('Профиль')}</Label>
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
