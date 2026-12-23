import { useAppStore } from '../store/useAppStore.ts';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface RequestOpts extends RequestInit {
  superAuth?: boolean;
  skipSucursal?: boolean;
}

export async function apiRequest<T = unknown>(
  path: string,
  opts: RequestOpts = {}
): Promise<T> {
  const { session, sucursalActivaId, superSession } = useAppStore.getState();
  const headers = new Headers(opts.headers || {});
  if (!headers.has('Content-Type') && !(opts.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  if (opts.superAuth) {
    if (superSession?.accessToken) {
      headers.set('Authorization', `Bearer ${superSession.accessToken}`);
    }
  } else {
    if (session?.accessToken) {
      headers.set('Authorization', `Bearer ${session.accessToken}`);
    }
    if (!opts.skipSucursal && sucursalActivaId) {
      headers.set('X-Sucursal-Id', sucursalActivaId);
    }
  }

  const res = await fetch(`/api${path}`, {
    ...opts,
    headers,
  });

  if (!res.ok) {
    let data: { code?: string; message?: string; details?: unknown } = {};
    try {
      data = await res.json();
    } catch {
      // ignore non-json
    }
    throw new ApiError(
      res.status,
      data.code || 'HTTP_ERROR',
      data.message || `Error ${res.status}`,
      data.details
    );
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return (await res.json()) as T;
  }
  return (await res.blob()) as unknown as T;
}

export async function downloadFile(path: string, filename: string, superAuth = false) {
  const blob = await apiRequest<Blob>(path, { method: 'GET', superAuth });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
