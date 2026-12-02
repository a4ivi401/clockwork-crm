import type { Locale } from '.';

/** Report (xlsx) labels per language — mirror of backend/src/modules/exports/ReportLabels.ts, used by the preview. */
export interface ReportLabels {
  title: string;
  number: string;
  period: string;
  executor: string;
  client: string;
  rate: string;
  exchangeRate: string;
  paymentDetails: string;
  totalHours: string;
  dueUsd: string;
  dueUah: string;
  tasks: string;
  columns: [date: string, stage: string, task: string, hours: string, sumUsd: string, comment: string];
}

export const REPORT_LABELS: Record<Locale, ReportLabels> = {
  uk: {
    title: 'Звіт про виконані роботи',
    number: '№ звіту',
    period: 'Період',
    executor: 'Виконавець',
    client: 'Замовник',
    rate: 'Ставка, $ за годину',
    exchangeRate: 'Курс, грн за $ (НБУ на дату звіту)',
    paymentDetails: 'Реквізити для оплати',
    totalHours: 'Разом годин',
    dueUsd: 'До сплати, $',
    dueUah: 'До сплати, грн',
    tasks: 'Виконані задачі',
    columns: ['Дата', 'Етап', 'Задача', 'Годин', 'Сума, $', 'Коментар'],
  },
  ru: {
    title: 'Отчёт о выполненных работах',
    number: '№ отчёта',
    period: 'Период',
    executor: 'Исполнитель',
    client: 'Заказчик',
    rate: 'Ставка, $ в час',
    exchangeRate: 'Курс, грн за $ (НБУ на дату отчёта)',
    paymentDetails: 'Реквизиты для оплаты',
    totalHours: 'Всего часов',
    dueUsd: 'К оплате, $',
    dueUah: 'К оплате, грн',
    tasks: 'Выполненные задачи',
    columns: ['Дата', 'Этап', 'Задача', 'Часов', 'Сумма, $', 'Комментарий'],
  },
  en: {
    title: 'Statement of Work Performed',
    number: 'Report No.',
    period: 'Period',
    executor: 'Contractor',
    client: 'Client',
    rate: 'Rate, $ per hour',
    exchangeRate: 'Rate, UAH per $ (NBU, report date)',
    paymentDetails: 'Payment details',
    totalHours: 'Total hours',
    dueUsd: 'Amount due, $',
    dueUah: 'Amount due, UAH',
    tasks: 'Completed tasks',
    columns: ['Date', 'Stage', 'Task', 'Hours', 'Amount, $', 'Comment'],
  },
};

const KEY = 'cw.reportLanguage';
/** Last language a report was exported in (Ukrainian by default — the original template). */
export const lastReportLanguage = (): Locale => {
  const v = localStorage.getItem(KEY);
  return v === 'ru' || v === 'en' || v === 'uk' ? v : 'uk';
};
export const rememberReportLanguage = (l: Locale) => localStorage.setItem(KEY, l);
