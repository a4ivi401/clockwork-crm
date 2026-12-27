import type { Locale } from './Locale.js';

type Params = Record<string, string | number>;
type Entry = Record<Locale, string>;

/**
 * User-facing server messages. Errors carry a key; the error handler renders it in the request's language
 * (Accept-Language, sent by the SPA). `{name}` placeholders are filled from params.
 */
export const MESSAGES = {
  'auth.required': { ru: 'Требуется авторизация', uk: 'Потрібна авторизація', en: 'Authentication required' },
  'auth.invalidCredentials': { ru: 'Неверный логин или пароль', uk: 'Невірний логін або пароль', en: 'Invalid login or password' },
  'auth.sessionExpired': { ru: 'Сессия истекла, войдите снова', uk: 'Сесія закінчилась, увійдіть знову', en: 'Session expired, please sign in again' },
  'auth.tooManyAttempts': {
    ru: 'Слишком много неудачных попыток входа. Попробуйте позже',
    uk: 'Забагато невдалих спроб входу. Спробуйте пізніше',
    en: 'Too many failed sign-in attempts. Try again later',
  },
  'auth.wrongCurrentPassword': { ru: 'Текущий пароль неверен', uk: 'Поточний пароль невірний', en: 'Current password is incorrect' },
  'auth.invalidToken': { ru: 'Недействительный или отозванный токен', uk: 'Недійсний або відкликаний токен', en: 'Invalid or revoked token' },
  'auth.insufficientScope': { ru: 'Недостаточно прав у токена', uk: 'Недостатньо прав у токена', en: 'Token lacks required scope' },

  'server.unknownHost': {
    ru: 'Неизвестный адрес сервера. Администратору: задайте PUBLIC_URL',
    uk: 'Невідома адреса сервера. Адміністратору: задайте PUBLIC_URL',
    en: 'Unknown server address. Administrator: set PUBLIC_URL',
  },
  'oauth.invalidRequest': { ru: 'Некорректный запрос на подключение. Начните подключение заново в Claude', uk: 'Некоректний запит на підключення. Почніть підключення заново в Claude', en: 'Invalid connection request. Start connecting again from Claude' },
  'validation.invalidData': { ru: 'Некорректные данные', uk: 'Некоректні дані', en: 'Invalid data' },
  'validation.emptyPatch': { ru: 'Передайте хотя бы одно поле для обновления', uk: 'Передайте щонайменше одне поле для оновлення', en: 'Provide at least one field to update' },
  'validation.invalidParam': { ru: 'Некорректный параметр {name}', uk: 'Некоректний параметр {name}', en: 'Invalid parameter {name}' },
  'validation.invalidId': { ru: 'Некорректный идентификатор', uk: 'Некоректний ідентифікатор', en: 'Invalid identifier' },
  'validation.imageType': { ru: 'Допустимы только PNG, JPEG или WebP', uk: 'Дозволені лише PNG, JPEG або WebP', en: 'Only PNG, JPEG or WebP are allowed' },
  'validation.noFile': { ru: 'Файл не передан', uk: 'Файл не передано', en: 'No file uploaded' },

  'notFound.route': { ru: 'Маршрут не найден', uk: 'Маршрут не знайдено', en: 'Route not found' },
  'notFound.project': { ru: 'Проект не найден', uk: 'Проєкт не знайдено', en: 'Project not found' },
  'notFound.stage': { ru: 'Этап не найден', uk: 'Етап не знайдено', en: 'Stage not found' },
  'notFound.task': { ru: 'Задача не найдена', uk: 'Задачу не знайдено', en: 'Task not found' },
  'notFound.subtask': { ru: 'Подзадача не найдена', uk: 'Підзадачу не знайдено', en: 'Subtask not found' },
  'notFound.artifact': { ru: 'Артефакт не найден', uk: 'Артефакт не знайдено', en: 'Artifact not found' },
  'notFound.artifactFile': { ru: 'Файл артефакта не найден', uk: 'Файл артефакту не знайдено', en: 'Artifact file not found' },
  'notFound.artifactLink': { ru: 'Связь не найдена', uk: 'Зв’язок не знайдено', en: 'Link not found' },
  'notFound.timeEntry': { ru: 'Запись времени не найдена', uk: 'Запис часу не знайдено', en: 'Time entry not found' },
  'notFound.export': { ru: 'Отчёт не найден', uk: 'Звіт не знайдено', en: 'Report not found' },
  'notFound.apiToken': { ru: 'Токен не найден', uk: 'Токен не знайдено', en: 'Token not found' },
  'notFound.user': { ru: 'Пользователь не найден', uk: 'Користувача не знайдено', en: 'User not found' },

  'http.conflict': { ru: 'Конфликт данных, обновите страницу', uk: 'Конфлікт даних, оновіть сторінку', en: 'Data conflict, please reload the page' },
  'http.tooLarge': { ru: 'Слишком большой файл', uk: 'Завеликий файл', en: 'File is too large' },
  'http.internal': { ru: 'Внутренняя ошибка сервера', uk: 'Внутрішня помилка сервера', en: 'Internal server error' },

  'artifact.selfLink': { ru: 'Нельзя связать артефакт сам с собой', uk: 'Не можна пов’язати артефакт сам із собою', en: 'An artifact cannot link to itself' },
  'artifact.crossTaskLink': {
    ru: 'Связывать можно только артефакты одной задачи',
    uk: 'Пов’язувати можна лише артефакти однієї задачі',
    en: 'Only artifacts of the same task can be linked',
  },
  'subtask.moveOtherProject': { ru: 'Подзадачу нельзя перенести в другой проект', uk: 'Підзадачу не можна перенести в інший проєкт', en: 'A subtask cannot be moved to another project' },
  'task.moveOtherProject': {
    ru: 'Задачу можно перенести только в этап того же проекта',
    uk: 'Задачу можна перенести лише в етап того ж проєкту',
    en: 'A task can only be moved to a stage of the same project',
  },

  'timer.alreadyRunning': { ru: 'Уже запущен другой таймер', uk: 'Вже запущено інший таймер', en: 'Another timer is already running' },
  'time.startInFuture': { ru: 'Начало не может быть в будущем', uk: 'Початок не може бути в майбутньому', en: 'Start cannot be in the future' },
  'time.endBeforeStart': { ru: 'Окончание должно быть позже начала', uk: 'Кінець має бути пізніше за початок', en: 'End must be after start' },
  'time.tooLong': { ru: 'Одна запись не может быть длиннее 24 часов', uk: 'Один запис не може бути довшим за 24 години', en: 'A single entry cannot exceed 24 hours' },
  'time.endInFuture': { ru: 'Окончание не может быть в будущем', uk: 'Кінець не може бути в майбутньому', en: 'End cannot be in the future' },
  'time.periodOrder': { ru: 'Начало периода должно быть раньше конца', uk: 'Початок періоду має бути раніше за кінець', en: 'Period start must be before its end' },

  'export.periodOrder': { ru: 'Начало периода позже конца', uk: 'Початок періоду пізніше за кінець', en: 'Period start is after its end' },
  'export.empty': {
    ru: 'За выбранный период нет учтённого времени',
    uk: 'За обраний період немає врахованого часу',
    en: 'No tracked time in the selected period',
  },
  'rate.unavailable': { ru: 'Не удалось получить курс НБУ: {reason}', uk: 'Не вдалося отримати курс НБУ: {reason}', en: 'Could not fetch the NBU rate: {reason}' },
  'rate.noRate': { ru: 'НБУ не вернул курс на эту дату', uk: 'НБУ не повернув курс на цю дату', en: 'NBU returned no rate for this date' },

  'project.defaultStage': { ru: 'Основной этап', uk: 'Основний етап', en: 'Main stage' },
} satisfies Record<string, Entry>;

export type MessageKey = keyof typeof MESSAGES;

export function translate(key: MessageKey, locale: Locale, params?: Params): string {
  const text = MESSAGES[key][locale];
  return params ? text.replace(/\{(\w+)\}/g, (m, p: string) => (p in params ? String(params[p]) : m)) : text;
}
