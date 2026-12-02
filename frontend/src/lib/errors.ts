import { toast } from '@heroui/react';
import { ApiError } from '../api/client';
import { t } from '../i18n';

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return t('Что-то пошло не так');
}

export function toastError(e: unknown, title = t('Не удалось выполнить действие')) {
  toast.danger(title, { description: errorMessage(e) });
}
