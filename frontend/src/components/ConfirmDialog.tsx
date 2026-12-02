import { Button, Input, Label, TextField } from '@heroui/react';
import { useState, type ReactNode } from 'react';
import { AppModal } from './AppModal';
import { t } from '../i18n';

interface Props {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description: ReactNode;
  confirmLabel: string;
  onConfirm: () => Promise<unknown> | void;
  /** When set, the user must type this text to enable the button (irreversible actions). */
  confirmText?: string;
}

export function ConfirmDialog({ isOpen, onOpenChange, title, description, confirmLabel, onConfirm, confirmText }: Props) {
  const [typed, setTyped] = useState('');
  const [pending, setPending] = useState(false);
  const enabled = !confirmText || typed.trim() === confirmText.trim();

  const close = (open: boolean) => {
    if (!open) setTyped('');
    onOpenChange(open);
  };

  const confirm = async () => {
    setPending(true);
    try {
      await onConfirm();
      close(false);
    } finally {
      setPending(false);
    }
  };

  return (
    <AppModal
      isOpen={isOpen}
      onOpenChange={close}
      title={title}
      subtitle={description}
      width={440}
      footer={
        <>
          <Button variant="secondary" onPress={() => close(false)}>{t('Отмена')}</Button>
          <Button variant="danger" isDisabled={!enabled} isPending={pending} onPress={confirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {confirmText && (
        <TextField value={typed} onChange={setTyped} autoFocus>
          <Label className="text-xs font-medium text-ink-2">{t('Введите «{text}», чтобы подтвердить', { text: confirmText ?? '' })}</Label>
          <Input onKeyDown={(e) => e.key === 'Enter' && enabled && void confirm()} />
        </TextField>
      )}
    </AppModal>
  );
}
