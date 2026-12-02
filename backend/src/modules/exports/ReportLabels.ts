import type { Locale } from '../../core/i18n/Locale.js';

/** Language of an exported report. Ukrainian is the default (the user's original template). */
export type ReportLanguage = Locale;
export const DEFAULT_REPORT_LANGUAGE: ReportLanguage = 'uk';

export interface ReportLabels {
  title: string;
  numberSign: string; // in the file name: "№5" / "No. 5"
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
  uahFormat: string; // Excel number format for UAH amounts
  intlLocale: string; // month name in the sheet name
}

/** Cell texts of the "Звіт про виконані роботи" layout per language. Keep in sync with frontend/src/i18n/report.ts. */
export const REPORT_LABELS: Record<ReportLanguage, ReportLabels> = {
  uk: {
    title: 'Звіт про виконані роботи',
    numberSign: '№',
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
    uahFormat: '#,##0.00 "грн"',
    intlLocale: 'uk-UA',
  },
  ru: {
    title: 'Отчёт о выполненных работах',
    numberSign: '№',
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
    uahFormat: '#,##0.00 "грн"',
    intlLocale: 'ru-RU',
  },
  en: {
    title: 'Statement of Work Performed',
    numberSign: 'No. ',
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
    uahFormat: '#,##0.00 "UAH"',
    intlLocale: 'en-US',
  },
};
