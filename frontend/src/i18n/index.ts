import { en, type Key } from './en';
import { uk } from './uk';

/**
 * Tiny i18n: keys are the Russian source strings; `en`/`uk` map them to translations (checked for completeness
 * by the type system). Changing the language reloads the page, so `t()` is a plain function, usable anywhere —
 * module-level constants and toasts included.
 */
export type Locale = 'ru' | 'uk' | 'en';
export const LOCALES: Array<{ id: Locale; label: string; short: string }> = [
  { id: 'uk', label: 'Українська', short: 'UA' },
  { id: 'ru', label: 'Русский', short: 'RU' },
  { id: 'en', label: 'English', short: 'EN' },
];
export type { Key };

const STORAGE_KEY = 'cw.locale';
const isLocale = (v: unknown): v is Locale => v === 'ru' || v === 'uk' || v === 'en';

function detect(): Locale {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (isLocale(saved)) return saved;
  for (const lang of navigator.languages ?? [navigator.language]) {
    const tag = lang.slice(0, 2).toLowerCase();
    if (isLocale(tag)) return tag;
  }
  return 'ru';
}

let current: Locale = detect();
document.documentElement.lang = current;

export const getLocale = (): Locale => current;

/** True once the user picked a language on this device (otherwise it was guessed from the browser). */
export const hasSavedLocale = () => isLocale(localStorage.getItem(STORAGE_KEY));

/** Saves the language on this device and reloads the page to apply it everywhere. */
export function setLocale(locale: Locale) {
  localStorage.setItem(STORAGE_KEY, locale);
  if (locale !== current) window.location.reload();
}

const DICTS: Record<Exclude<Locale, 'ru'>, Record<Key, string>> = { en, uk };

type Params = Record<string, string | number>;

export function t(key: Key, params?: Params): string {
  const text = current === 'ru' ? key : DICTS[current][key];
  return params ? text.replace(/\{(\w+)\}/g, (m: string, p: string) => (p in params ? String(params[p]) : m)) : text;
}

// ---------- plurals ----------

const PLURALS = {
  ru: { project: ['проект', 'проекта', 'проектов'], task: ['задача', 'задачи', 'задач'] },
  uk: { project: ['проєкт', 'проєкти', 'проєктів'], task: ['задача', 'задачі', 'задач'] },
  en: { project: ['project', 'projects'], task: ['task', 'tasks'] },
} satisfies Record<Locale, Record<string, string[]>>;

export type PluralWord = keyof (typeof PLURALS)['ru'];

/** "5 проектов" / "5 проєктів" / "5 projects" */
export function tn(n: number, word: PluralWord): string {
  const forms = PLURALS[current][word];
  if (current === 'en') return `${n} ${n === 1 ? forms[0] : forms[1]}`;
  const m10 = n % 10;
  const m100 = n % 100;
  const i = m10 === 1 && m100 !== 11 ? 0 : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? 1 : 2;
  return `${n} ${forms[i]}`;
}

/** BCP-47 locale for Intl formatting. */
export function intlLocale(): string {
  return current === 'uk' ? 'uk-UA' : current === 'en' ? 'en-GB' : 'ru-RU';
}
