import { intlLocale, t } from '../i18n';

const num = (min: number, max: number) =>
  new Intl.NumberFormat(intlLocale(), { minimumFractionDigits: min, maximumFractionDigits: max });

export const money = (usd: number) => `$${num(2, 2).format(usd)}`;
export const uah = (v: number) => t('{v} грн', { v: num(2, 2).format(v) });
export const decimal2 = (v: number) => num(2, 2).format(v);

/** 18.5 → "18,5 ч" */
export const hours = (seconds: number) => t('{v} ч', { v: num(1, 1).format(seconds / 3600) });

/** 4365 → "1:12:45" */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

/** 4365 → "1 ч 12 мин" */
export function humanDuration(seconds: number): string {
  const total = Math.round(seconds / 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h && m) return t('{h} ч {m} мин', { h, m });
  if (h) return t('{v} ч', { v: h });
  return t('{m} мин', { m });
}

/** 'YYYY-MM-DD' → '01.12.2026' */
export function dmy(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}.${m}.${y}`;
}

export const time = (iso: string) =>
  new Date(iso).toLocaleTimeString(intlLocale(), { hour: '2-digit', minute: '2-digit' });

export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString(intlLocale(), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

export const weekday = (iso: string) => new Date(iso).toLocaleDateString(intlLocale(), { weekday: 'long' });

/** Local calendar date as 'YYYY-MM-DD'. */
export function isoDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function relativeDay(iso: string): string {
  const d = new Date(iso);
  const diff = Math.round((startOfDay(new Date()).getTime() - startOfDay(d).getTime()) / 86_400_000);
  if (diff === 0) return t('Сегодня');
  if (diff === 1) return t('Вчера');
  return d.toLocaleDateString(intlLocale(), { day: 'numeric', month: 'long' });
}

export function relativeTime(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return t('только что');
  if (mins < 60) return t('{n} мин назад', { n: mins });
  const h = Math.round(mins / 60);
  if (h < 24) return t('{n} ч назад', { n: h });
  const d = Math.round(h / 24);
  if (d === 1) return t('вчера');
  return t('{n} дн. назад', { n: d });
}

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join('') || '?'
  );
}

/** Parses "25,5" / "25.5" into a number, or null. */
export function parseNumber(s: string): number | null {
  const n = Number(s.replace(/\s/g, '').replace(',', '.'));
  return s.trim() !== '' && Number.isFinite(n) ? n : null;
}

/** ISO bounds [from, to) of local calendar days `fromIso`..`toIso` inclusive ('YYYY-MM-DD'). */
export function dayBounds(fromIso: string, toIso: string = fromIso): { from: string; to: string } {
  const [fy, fm, fd] = fromIso.split('-').map(Number) as [number, number, number];
  const [ty, tm, td] = toIso.split('-').map(Number) as [number, number, number];
  return { from: new Date(fy, fm - 1, fd).toISOString(), to: new Date(ty, tm - 1, td + 1).toISOString() };
}

/** 1536 → "1,5 КБ" */
export function fileSize(bytes: number): string {
  const units = [t('Б'), t('КБ'), t('МБ'), t('ГБ')];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${num(0, i === 0 || v >= 10 ? 0 : 1).format(v)} ${units[i]}`;
}
