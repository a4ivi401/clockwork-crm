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
      <Modal.Container placement="top" className="pt-[12vh]">
        <Modal.Dialog className="overflow-hidden rounded-[14px] p-0" style={{ maxWidth: width, width: '100%' }}>
          <Modal.CloseTrigger className="top-4 right-4" />
          <Modal.Header className="flex flex-col items-start gap-1 px-6 pt-5 pb-2">
            <Modal.Heading className="text-lg font-semibold tracking-tight">{title}</Modal.Heading>
            {subtitle && <p className="text-sm leading-relaxed text-ink-2">{subtitle}</p>}
          </Modal.Header>
          {children && <Modal.Body className="flex flex-col gap-4 px-6 pt-3 pb-5">{children}</Modal.Body>}
          {footer && (
            <Modal.Footer className="flex items-center justify-end gap-2 border-t border-line bg-[#FAF9F7] px-6 py-3.5">
              {footer}
            </Modal.Footer>
          )}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
