import { useCallback, useEffect, useState } from 'react';
import { Clock, CheckCircle2, Flame } from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import { useAppStore } from '../../store/useAppStore.ts';
import { formatRelative, ESTADO_ITEM_LABEL, ESTADO_PEDIDO_LABEL } from '../../lib/format.ts';
import type { Pedido, EstadoItem } from '../../types/cafeflow.ts';

export function CocinaPage() {
  const lastSyncEventAt = useAppStore((s) => s.lastSyncEventAt);
  const [cola, setCola] = useState<Pedido[]>([]);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await apiRequest<Pedido[]>('/cocina/cola');
      setCola(data);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar la cola de cocina');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, lastSyncEventAt]);

  const setItemEstado = async (itemId: string, estadoItem: EstadoItem) => {
    try {
      await apiRequest(`/pedido-items/${itemId}/estado`, {
        method: 'PATCH',
        body: JSON.stringify({ estadoItem }),
      });
      load();
    } catch {
      // handled
    }
  };

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Cocina y barra en vivo</h1>
        <p className="mt-1 text-sm text-slate-500">
          {cola.length} {cola.length === 1 ? 'comanda activa' : 'comandas activas'} · Toca cada ítem para avanzar su estado.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          {error}
        </div>
      )}

      {cola.length === 0 && !error ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
          <p className="mt-3 text-sm font-medium text-slate-900">Todo al día</p>
          <p className="mt-1 text-xs text-slate-500">No hay pedidos pendientes de preparación en este momento.</p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4 items-start">
          {cola.map((ped) => (
            <div key={ped.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
                <div>
                  <span className="font-display font-bold text-slate-900">Mesa {ped.mesaNumero}</span>
                  <span className="ml-2 text-xs text-slate-500">#{ped.codigoCorto}</span>
                </div>
                <span className="text-xs font-medium text-slate-600">
                  {ESTADO_PEDIDO_LABEL[ped.estado]}
                </span>
              </div>

              <div className="px-4 py-2 text-[11px] text-slate-500 flex items-center justify-between border-b border-slate-100">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {formatRelative(ped.createdAt)}
                </span>
                <span>{ped.origen === 'qr_cliente' ? 'QR cliente' : ped.meseroNombre || 'Mesero'}</span>
              </div>

              <div className="p-3 space-y-2">
                {(ped.items || []).map((it) => {
                  const nextEstado: EstadoItem =
                    it.estadoItem === 'enviado'
                      ? 'preparando'
                      : it.estadoItem === 'preparando'
                      ? 'listo'
                      : 'listo';
                  const styleClass =
                    it.estadoItem === 'listo'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : it.estadoItem === 'preparando'
                      ? 'bg-amber-50 border-amber-200 text-amber-900'
                      : 'bg-white border-slate-200 text-slate-900 hover:bg-slate-50';

                  return (
                    <button
                      key={it.id}
                      onClick={() => setItemEstado(it.id, nextEstado)}
                      className={`w-full text-left rounded-lg border p-3 transition-colors cursor-pointer ${styleClass}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-sm font-medium">
                          <span className="font-mono font-bold mr-1.5">{it.cantidad}x</span>
                          {it.nombreSnapshot}
                        </span>
                        <span className="text-[11px] font-medium inline-flex items-center gap-1 shrink-0">
                          {it.estadoItem === 'preparando' && <Flame className="w-3 h-3" />}
                          {it.estadoItem === 'listo' && <CheckCircle2 className="w-3 h-3" />}
                          {ESTADO_ITEM_LABEL[it.estadoItem]}
                        </span>
                      </div>
                      {(it.modificadoresJson || []).length > 0 && (
                        <p className="mt-1 text-xs opacity-80">
                          {it.modificadoresJson.map((m) => m.opcionNombre).join(', ')}
                        </p>
                      )}
                      {it.notas && (
                        <p className="mt-1 text-xs italic opacity-90">Nota: {it.notas}</p>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
