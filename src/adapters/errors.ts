export type AdapterErrorCode = 'not_loaded' | 'admin_required' | 'otbr_missing' | 'timeout' | 'failed' | 'needs_scan';

/** A typed adapter failure, so the card can show a specific message per network. */
export class AdapterError extends Error {
  constructor(public code: AdapterErrorCode, message: string, public cause?: unknown) {
    super(message);
    this.name = 'AdapterError';
  }
}

/** Maps a Home Assistant WebSocket/REST error to an AdapterError. */
export function classify(e: unknown, fallback: AdapterErrorCode = 'failed'): AdapterError {
  if (e instanceof AdapterError) return e;
  const o = (e ?? {}) as { code?: string | number; message?: string; status?: number; status_code?: number };
  const msg = String(o.message ?? o.code ?? e ?? 'unknown error');
  const status = o.status ?? o.status_code;
  if (o.code === 'unauthorized' || status === 401 || status === 403 || /unauthori[sz]ed|admin/i.test(msg))
    return new AdapterError('admin_required', 'This needs a Home Assistant administrator account', e);
  if (o.code === 'unknown_command' || o.code === 'not_found' || /unknown command|not (found|loaded)/i.test(msg))
    return new AdapterError('not_loaded', msg, e);
  if (o.code === 'timeout' || /time(d)? ?out/i.test(msg)) return new AdapterError('timeout', msg, e);
  return new AdapterError(fallback, msg, e);
}

/** Rejects with a timeout AdapterError if the promise does not settle in time. */
export function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new AdapterError('timeout', `${what} did not answer within ${Math.round(ms / 1000)} s`)), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}
