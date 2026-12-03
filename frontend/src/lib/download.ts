import { toast } from '@heroui/react';
import { t } from '../i18n';
import { toastError } from './errors';

/**
 * True inside a web app added to the Home Screen on iPhone/iPad (`navigator.standalone` exists only on iOS).
 * There `<a download>` fails silently (WebKit bugs 209407, 275288) and a new window doesn't share the app's cookies,
 * so files are fetched in-app and handed to the share sheet («Сохранить в Файлы»).
 */
export function isIosWebApp(): boolean {
  return (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** Triggers a browser download of a same-origin URL (cookies are sent). */
export function download(url: string) {
  if (isIosWebApp()) {
    void shareFile(url);
    return;
  }
  const a = document.createElement('a');
  a.href = url;
  a.download = '';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** For `<a href download>` links: lets the browser handle them, except in the iOS web app. */
export function onDownloadClick(url: string) {
  return (e: { preventDefault(): void }) => {
    if (!isIosWebApp()) return;
    e.preventDefault();
    void shareFile(url);
  };
}

async function shareFile(url: string) {
  let file: File;
  try {
    const res = await fetch(url, { credentials: 'same-origin' });
    if (!res.ok) throw new Error(t('Ошибка {status}', { status: res.status }));
    const blob = await res.blob();
    file = new File([blob], fileNameFrom(res.headers.get('Content-Disposition')) ?? 'file', { type: blob.type });
  } catch (e) {
    toastError(e, t('Не удалось скачать файл'));
    return;
  }
  if (!navigator.canShare?.({ files: [file] })) {
    toastError(null, t('Не удалось скачать файл'));
    return;
  }
  try {
    await navigator.share({ files: [file] });
  } catch (e) {
    // A slow fetch uses up the tap's activation, so iOS refuses the share sheet: ask for one more tap.
    if (e instanceof DOMException && e.name === 'NotAllowedError') offerShare(file);
  }
}

function offerShare(file: File) {
  const key = toast(t('Файл готов'), {
    description: file.name,
    timeout: 15000,
    actionProps: {
      children: t('Сохранить'),
      variant: 'tertiary',
      onPress: () => {
        toast.close(key);
        navigator.share({ files: [file] }).catch(() => undefined);
      },
    },
  });
}

function fileNameFrom(header: string | null): string | null {
  if (!header) return null;
  const star = header.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  if (star) {
    try {
      return decodeURIComponent(star);
    } catch {
      /* fall through */
    }
  }
  return header.match(/filename="([^"]+)"/i)?.[1] ?? null;
}
