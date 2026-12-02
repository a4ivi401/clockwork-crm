import { toast } from '@heroui/react';
import { useSyncExternalStore } from 'react';
import { t } from '../i18n';

/**
 * Deletes with a 5-second "Вернуть" window: the item is hidden immediately (optimistic),
 * the request is sent only when the toast expires. Hidden ids are global so every view hides them.
 */
const hidden = new Set<string>();
const listeners = new Set<() => void>();
let snapshot: ReadonlySet<string> = new Set();
const emit = () => {
  snapshot = new Set(hidden);
  listeners.forEach((l) => l());
};

export function useHiddenIds(): ReadonlySet<string> {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snapshot,
  );
}

export function deleteWithUndo(opts: {
  id: string;
  title: string;
  description?: string;
  perform: () => Promise<unknown>;
  onError?: (e: unknown) => void;
}) {
  hidden.add(opts.id);
  emit();
  let undone = false;
  const key = toast(opts.title, {
    description: opts.description,
    timeout: 5000,
    actionProps: {
      children: t('Вернуть'),
      variant: 'tertiary',
      onPress: () => {
        undone = true;
        hidden.delete(opts.id);
        emit();
        toast.close(key);
      },
    },
    onClose: () => {
      if (undone) return;
      opts
        .perform()
        .catch((e) => opts.onError?.(e))
        .finally(() => {
          hidden.delete(opts.id);
          emit();
        });
    },
  });
}
