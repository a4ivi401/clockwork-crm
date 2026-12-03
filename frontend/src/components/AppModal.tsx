import { Modal } from '@heroui/react';
import type { ReactNode } from 'react';

interface Props {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  width?: number;
  /** Prevent closing by backdrop click (forms with unsaved input). */
  isDismissable?: boolean;
}

/** Modal shell matching the design: heading + optional subtitle, body, tinted footer. */
export function AppModal({ isOpen, onOpenChange, title, subtitle, children, footer, width = 520, isDismissable = true }: Props) {
  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={onOpenChange} isDismissable={isDismissable} className="bg-ink/35">
      <Modal.Container placement="top" className="px-2 pt-[max(12px,env(safe-area-inset-top))] sm:px-4 sm:pt-[12vh]">
        <Modal.Dialog className="max-h-[calc(100dvh-24px)] overflow-y-auto rounded-[14px] p-0 sm:max-h-[calc(100dvh-20vh)]" style={{ maxWidth: width, width: '100%' }}>
          <Modal.CloseTrigger className="top-4 right-4" />
          <Modal.Header className="flex flex-col items-start gap-1 px-4 pt-5 pr-12 pb-2 sm:px-6">
            <Modal.Heading className="text-lg font-semibold tracking-tight">{title}</Modal.Heading>
            {subtitle && <p className="text-sm leading-relaxed text-ink-2">{subtitle}</p>}
          </Modal.Header>
          {children && <Modal.Body className="flex flex-col gap-4 px-4 pt-3 pb-5 sm:px-6">{children}</Modal.Body>}
          {footer && (
            <Modal.Footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-[#FAF9F7] px-4 py-3.5 sm:px-6">
              {footer}
            </Modal.Footer>
          )}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
