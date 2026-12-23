import { useCallback, useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Plus, ArrowLeft, Send, Trash2, Receipt, Users } from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import { useAppStore } from '../../store/useAppStore.ts';
import { formatMoney, ESTADO_PEDIDO_LABEL, formatRelative } from '../../lib/format.ts';
import { enqueueSync } from '../../lib/db/dexie.ts';
import { refreshPendingCount } from '../../lib/sync/worker.ts';
import type { Mesa, Pedido, Producto, Categoria, PrintJob } from '../../types/cafeflow.ts';

interface MesaConEstado extends Mesa {
  estadoMesa: 'libre' | 'ocupada' | 'por_cobrar';
  ordenesAbiertas: number;
  totalAbierto: number;
  ordenes: Pedido[];
}

export function MeseroPage() {
  const { mesaId, pedidoId } = useParams();
  const navigate = useNavigate();
  const currency = useAppStore((s) => s.session?.negocio?.moneda || 'USD');
  const impresionHabilitada = useAppStore((s) => s.session?.negocio?.impresionHabilitada ?? true);
  const lastSyncEventAt = useAppStore((s) => s.lastSyncEventAt);
  const isOnline = useAppStore((s) => s.isOnline);
  const showPrintPreview = useAppStore((s) => s.showPrintPreview);

  const [mesas, setMesas] = useState<MesaConEstado[]>([]);
  const [catalogo, setCatalogo] = useState<{ categorias: Categoria[]; productos: Producto[] }>({
    categorias: [],
    productos: [],
  });
  const [pedidoActivo, setPedidoActivo] = useState<Pedido | null>(null);
  const [catSel, setCatSel] = useState('todas');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [m, c] = await Promise.all([
        apiRequest<MesaConEstado[]>('/mesas'),
        apiRequest<{ categorias: Categoria[]; productos: Producto[] }>('/catalogo'),
      ]);
      setMesas(m);
      setCatalogo(c);
      if (pedidoId) {
        const p = await apiRequest<Pedido>(`/pedidos/${pedidoId}`);
        setPedidoActivo(p);
      } else {
        setPedidoActivo(null);
      }
    } catch {
      // handled gracefully
    }
  }, [pedidoId]);

  useEffect(() => {
    loadData();
  }, [loadData, lastSyncEventAt]);

  const crearOrden = async (targetMesaId: string) => {
    setBusy(true);
    try {
      if (!isOnline) {
        const sid = await enqueueSync('pedido', 'create', {
          id: `offline-${Date.now()}`,
          mesaId: targetMesaId,
          estado: 'abierto',
        });
        await refreshPendingCount();
        setFeedback(`Orden guardada offline (${sid.slice(0, 8)}). Se sincronizará al volver internet.`);
        return;
      }
      const p = await apiRequest<Pedido>('/pedidos', {
        method: 'POST',
        body: JSON.stringify({ mesaId: targetMesaId }),
      });
      navigate(`/mesero/pedido/${p.id}`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Error al crear orden');
    } finally {
      setBusy(false);
    }
  };

  const agregarProducto = async (prod: Producto) => {
    if (!pedidoActivo) return;
    setBusy(true);
    try {
      const p = await apiRequest<Pedido>(`/pedidos/${pedidoActivo.id}/items`, {
        method: 'POST',
        body: JSON.stringify({ productoId: prod.id, cantidad: 1 }),
      });
      setPedidoActivo(p);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'No se pudo agregar el producto');
    } finally {
      setBusy(false);
    }
  };

  const quitarItem = async (itemId: string) => {
    if (!pedidoActivo) return;
    try {
      const p = await apiRequest<Pedido>(`/pedidos/${pedidoActivo.id}/items/${itemId}`, {
        method: 'DELETE',
      });
      setPedidoActivo(p);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Error al eliminar');
    }
  };

  const enviarCocina = async () => {
    if (!pedidoActivo) return;
    setBusy(true);
    try {
      const res = await apiRequest<{ pedido: Pedido; printJobs: PrintJob[] }>(
        `/pedidos/${pedidoActivo.id}/enviar`,
        { method: 'POST' }
      );
      setPedidoActivo(res.pedido);
      setFeedback('Pedido enviado a cocina y barra.');
      if (impresionHabilitada && res.printJobs?.length > 0) {
        showPrintPreview(res.printJobs);
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Error al enviar');
    } finally {
      setBusy(false);
    }
  };

  const solicitarCobro = async () => {
    if (!pedidoActivo) return;
    setBusy(true);
    try {
      const p = await apiRequest<Pedido>(`/pedidos/${pedidoActivo.id}/solicitar-cobro`, {
        method: 'POST',
      });
      setPedidoActivo(p);
      setFeedback('Orden enviada al panel de caja para cobro.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Error al solicitar cobro');
    } finally {
      setBusy(false);
    }
  };

  // Order editing view
  if (pedidoId && pedidoActivo) {
    const prods = catalogo.productos.filter(
      (p) => p.disponible && (catSel === 'todas' || p.categoriaId === catSel)
    );
    return (
      <div className="space-y-5 max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate(`/mesero/mesa/${pedidoActivo.mesaId}`)}
              className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="font-display text-xl font-bold text-slate-900">
                Mesa {pedidoActivo.mesaNumero} · Orden #{pedidoActivo.codigoCorto}
              </h1>
              <p className="text-xs text-slate-500">
                Estado: {ESTADO_PEDIDO_LABEL[pedidoActivo.estado]} · Origen: {pedidoActivo.origen === 'qr_cliente' ? 'QR cliente' : 'Mesero'}
              </p>
            </div>
          </div>
          {feedback && (
            <span className="text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg px-3 py-1.5">
              {feedback}
            </span>
          )}
        </div>

        <div className="grid lg:grid-cols-12 gap-5 items-start">
          {/* Catalog */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                onClick={() => setCatSel('todas')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                  catSel === 'todas' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'
                }`}
              >
                Todos
              </button>
              {catalogo.categorias.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setCatSel(c.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                    catSel === c.id ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'
                  }`}
                >
                  {c.nombre}
                </button>
              ))}
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              {prods.map((p) => (
                <button
                  key={p.id}
                  disabled={busy}
                  onClick={() => agregarProducto(p)}
                  className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left hover:border-teal-600 transition-colors cursor-pointer"
                >
                  <div className="w-14 h-14 rounded-lg bg-slate-100 overflow-hidden shrink-0">
                    {p.imagenUrl && (
                      <img src={p.imagenUrl} alt={p.nombre} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{p.nombre}</p>
                    <p className="font-mono text-xs font-semibold text-slate-600 tabular-nums mt-0.5">
                      {formatMoney(p.precio, currency)}
                    </p>
                  </div>
                  <Plus className="w-4 h-4 text-accent shrink-0" />
                </button>
              ))}
            </div>
          </div>

          {/* Current order summary */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="font-display font-semibold text-slate-900">Detalle de la orden</h2>
            <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
              {(pedidoActivo.items || []).length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">
                  Toca un producto para agregarlo a la orden.
                </p>
              ) : (
                (pedidoActivo.items || []).map((it) => (
                  <div key={it.id} className="py-2.5 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm text-slate-900">
                        <span className="font-mono font-semibold">{it.cantidad}x</span> {it.nombreSnapshot}
                      </p>
                      <p className="text-xs text-slate-500">
                        {it.enviadoCocina ? `Cocina: ${it.estadoItem}` : 'Sin enviar'}
                        {it.notas ? ` · ${it.notas}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-sm tabular-nums text-slate-900">
                        {formatMoney(it.precioSnapshot * it.cantidad, currency)}
                      </span>
                      {pedidoActivo.estado !== 'pagado' && (
                        <button
                          onClick={() => quitarItem(it.id)}
                          className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                          aria-label="Eliminar ítem"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="pt-3 border-t border-slate-200 space-y-1 text-xs text-slate-600">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">{formatMoney(pedidoActivo.subtotal, currency)}</span>
              </div>
              <div className="flex justify-between">
                <span>Impuesto</span>
                <span className="font-mono tabular-nums">{formatMoney(pedidoActivo.impuesto, currency)}</span>
              </div>
              <div className="flex justify-between text-sm font-semibold text-slate-900 pt-1">
                <span>Total</span>
                <span className="font-mono tabular-nums">{formatMoney(pedidoActivo.total, currency)}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                disabled={busy || (pedidoActivo.items || []).length === 0}
                onClick={enviarCocina}
                className="btn-accent rounded-lg py-2.5 px-3 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Enviar pedido
              </button>
              <button
                disabled={busy || (pedidoActivo.items || []).length === 0}
                onClick={solicitarCobro}
                className="rounded-lg border border-slate-300 bg-white py-2.5 px-3 text-xs font-semibold text-slate-900 hover:bg-slate-50 flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Receipt className="w-3.5 h-3.5" />
                Pedir cuenta
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Single mesa orders list
  if (mesaId) {
    const mesa = mesas.find((m) => m.id === mesaId);
    return (
      <div className="space-y-5 max-w-4xl">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate('/mesero')}
              className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900">
                Mesa {mesa?.numero || ''}
              </h1>
              <p className="text-xs text-slate-500">
                {mesa?.zona || 'Salón'} · Capacidad {mesa?.capacidad || 0} · {mesa?.ordenesAbiertas || 0} órdenes activas
              </p>
            </div>
          </div>
          <button
            disabled={busy}
            onClick={() => mesa && crearOrden(mesa.id)}
            className="btn-accent rounded-lg px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Nueva orden
          </button>
        </div>

        <div className="space-y-3">
          {!mesa || mesa.ordenes.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <p className="text-sm text-slate-600">Esta mesa está libre y sin órdenes abiertas.</p>
              <button
                onClick={() => mesa && crearOrden(mesa.id)}
                className="btn-accent mt-4 rounded-lg px-5 py-2.5 text-xs font-semibold cursor-pointer"
              >
                Abrir primera orden
              </button>
            </div>
          ) : (
            mesa.ordenes.map((ord) => (
              <div
                key={ord.id}
                onClick={() => navigate(`/mesero/pedido/${ord.id}`)}
                className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-4 hover:border-slate-300 cursor-pointer"
              >
                <div>
                  <p className="font-medium text-slate-900">
                    Orden #{ord.codigoCorto} · {ESTADO_PEDIDO_LABEL[ord.estado]}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {ord.items?.length || 0} productos · {ord.origen === 'qr_cliente' ? 'QR cliente' : 'Mesero'} · {formatRelative(ord.createdAt)}
                  </p>
                </div>
                <span className="font-mono text-base font-semibold text-slate-900 tabular-nums">
                  {formatMoney(ord.total, currency)}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  // Table map overview
  const libres = mesas.filter((m) => m.estadoMesa === 'libre').length;
  const ocupadas = mesas.filter((m) => m.estadoMesa === 'ocupada').length;
  const porCobrar = mesas.filter((m) => m.estadoMesa === 'por_cobrar').length;

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Mapa de mesas</h1>
          <p className="mt-1 text-sm text-slate-500">
            {libres} libres · {ocupadas} ocupadas · {porCobrar} por cobrar
          </p>
        </div>
        {feedback && <p className="text-xs text-teal-800">{feedback}</p>}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
        {mesas.map((mesa) => {
          const styleMap = {
            libre: 'border-slate-200 bg-white hover:border-slate-300',
            ocupada: 'border-sky-300 bg-sky-50/60 hover:border-sky-400',
            por_cobrar: 'border-amber-300 bg-amber-50/70 hover:border-amber-400',
          };
          const labelMap = {
            libre: 'Libre',
            ocupada: 'Ocupada',
            por_cobrar: 'Por cobrar',
          };
          const textMap = {
            libre: 'text-slate-500',
            ocupada: 'text-sky-800',
            por_cobrar: 'text-amber-800',
          };

          return (
            <button
              key={mesa.id}
              onClick={() => navigate(`/mesero/mesa/${mesa.id}`)}
              className={`text-left rounded-xl border p-5 transition-colors cursor-pointer ${styleMap[mesa.estadoMesa]}`}
            >
              <div className="flex items-start justify-between">
                <span className="font-display text-2xl font-bold text-slate-900 tabular-nums">
                  {mesa.numero}
                </span>
                <span className={`text-xs font-medium ${textMap[mesa.estadoMesa]}`}>
                  {labelMap[mesa.estadoMesa]}
                </span>
              </div>
              <p className="mt-3 text-xs text-slate-500 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" />
                <span>
                  {mesa.zona || 'Salón'} · {mesa.capacidad} pers.
                </span>
              </p>
              <div className="mt-3 pt-3 border-t border-slate-200/70 flex items-center justify-between text-xs">
                <span className="text-slate-500">
                  {mesa.ordenesAbiertas} {mesa.ordenesAbiertas === 1 ? 'orden' : 'órdenes'}
                </span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {mesa.totalAbierto > 0 ? formatMoney(mesa.totalAbierto, currency) : '—'}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
