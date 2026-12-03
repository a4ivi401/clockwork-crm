import { getLocale, t } from '../i18n';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }

  get retryAfterSec(): number | null {
    const d = this.details as { retryAfterSec?: number } | undefined;
    return typeof d?.retryAfterSec === 'number' ? d.retryAfterSec : null;
  }
}

type Listener = () => void;
const unauthorizedListeners = new Set<Listener>();

/** Subscribe to "session expired" (any 401 outside of the login call). */
export function onUnauthorized(fn: Listener): () => void {
  unauthorizedListeners.add(fn);
  return () => unauthorizedListeners.delete(fn);
}

function toApiError(status: number, data: unknown, path: string): ApiError {
  const err = (data as { error?: { code?: string; message?: string; details?: unknown } } | null)?.error ?? {};
  if (status === 401 && path !== '/auth/login') unauthorizedListeners.forEach((fn) => fn());
  if (status === 413 && !err.message) return new ApiError(413, 'TOO_LARGE', t('Слишком большой файл'));
  return new ApiError(status, err.code ?? 'HTTP_ERROR', err.message ?? t('Ошибка {status}', { status }), err.details);
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const isForm = body instanceof FormData;
  const res = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: {
      'Accept-Language': getLocale(),
      ...(body === undefined || isForm ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  });

  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw toApiError(res.status, data, path);
  return data as T;
}

/** Multipart upload with progress (fetch can't report upload progress). `onProgress` gets 0…1. */
function uploadWithProgress<T>(method: 'POST' | 'PUT', path: string, form: FormData, onProgress?: (fraction: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, `/api${path}`);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Accept-Language', getLocale());
    if (onProgress) xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      let data: unknown = null;
      try {
        data = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        /* proxy error page */
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data as T);
      else reject(toApiError(xhr.status, data, path));
    };
    xhr.onerror = () => reject(new ApiError(0, 'NETWORK', t('Нет соединения с сервером')));
    xhr.send(form);
  });
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {}),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, body),
  delete: (path: string) => request<void>('DELETE', path),
  upload: <T>(path: string, form: FormData) => request<T>('POST', path, form),
  uploadFile: <T>(path: string, form: FormData, onProgress?: (fraction: number) => void, method: 'POST' | 'PUT' = 'POST') =>
    uploadWithProgress<T>(method, path, form, onProgress),
};

/** Builds a query string, skipping empty values. */
export function qs(params: Record<string, string | undefined | null>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
}
