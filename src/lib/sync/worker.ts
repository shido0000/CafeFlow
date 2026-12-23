import { offlineDb } from '../db/dexie.ts';
import { apiRequest } from '../api.ts';
import { useAppStore } from '../../store/useAppStore.ts';

const BACKOFF_MS = [1000, 5000, 30000, 120000];
let workerTimer: number | null = null;
let flushing = false;

export async function refreshPendingCount(): Promise<number> {
  try {
    const count = await offlineDb.syncQueue
      .where('estado')
      .anyOf(['pendiente', 'enviando', 'error', 'conflicto'])
      .count();
    useAppStore.getState().setSyncStatus(count, flushing);
    return count;
  } catch {
    return 0;
  }
}

export async function flushSyncQueue(): Promise<void> {
  const { session, sucursalActivaId, isOnline } = useAppStore.getState();
  if (flushing || !isOnline || !session || !sucursalActivaId) {
    await refreshPendingCount();
    return;
  }

  const pending = await offlineDb.syncQueue
    .where('estado')
    .equals('pendiente')
    .limit(50)
    .toArray();

  if (pending.length === 0) {
    await refreshPendingCount();
    return;
  }

  flushing = true;
  useAppStore.getState().setSyncStatus(pending.length, true);

  try {
    for (const item of pending) {
      if (item.id) await offlineDb.syncQueue.update(item.id, { estado: 'enviando' });
    }

    const res = await apiRequest<{
      resultados: { syncId: string; resultado: 'ok' | 'duplicado' | 'error'; error?: string }[];
    }>('/sync/batch', {
      method: 'POST',
      body: JSON.stringify({
        items: pending.map((p) => ({
          syncId: p.syncId,
          entidad: p.entidad,
          operacion: p.operacion,
          payload: p.payload,
          deviceId: p.deviceId,
        })),
      }),
    });

    for (const r of res.resultados || []) {
      const local = pending.find((p) => p.syncId === r.syncId);
      if (!local?.id) continue;
      if (r.resultado === 'ok' || r.resultado === 'duplicado') {
        await offlineDb.syncQueue.delete(local.id);
      } else {
        const nextIntentos = local.intentos + 1;
        await offlineDb.syncQueue.update(local.id, {
          intentos: nextIntentos,
          estado: nextIntentos >= 5 ? 'error' : 'pendiente',
          lastAttemptAt: new Date().toISOString(),
          error: r.error,
        });
      }
    }
    useAppStore.getState().bumpSyncEvent();
  } catch (err) {
    for (const item of pending) {
      if (!item.id) continue;
      const nextIntentos = item.intentos + 1;
      const wait = BACKOFF_MS[Math.min(nextIntentos - 1, BACKOFF_MS.length - 1)];
      await offlineDb.syncQueue.update(item.id, {
        intentos: nextIntentos,
        estado: nextIntentos >= 5 ? 'conflicto' : 'pendiente',
        lastAttemptAt: new Date(Date.now() + wait).toISOString(),
        error: err instanceof Error ? err.message : 'Sin conexión',
      });
    }
  } finally {
    flushing = false;
    await refreshPendingCount();
  }
}

export function startSyncWorker() {
  if (workerTimer !== null) return;
  const onOnline = () => {
    useAppStore.getState().setOnline(true);
    flushSyncQueue();
  };
  const onOffline = () => {
    useAppStore.getState().setOnline(false);
    refreshPendingCount();
  };

  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);

  workerTimer = window.setInterval(() => {
    flushSyncQueue();
  }, 15000);

  refreshPendingCount();
}

export function stopSyncWorker() {
  if (workerTimer !== null) {
    window.clearInterval(workerTimer);
    workerTimer = null;
  }
}
