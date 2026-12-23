import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import {
  CreditCard,
  Banknote,
  ArrowLeftRight,
  Scissors,
  Ban,
  ArrowLeft,
  Wallet,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import { useAppStore } from '../../store/useAppStore.ts';
import {
  formatMoney,
  formatDateTime,
  formatRelative,
  ESTADO_PEDIDO_LABEL,
} from '../../lib/format.ts';
import type { Pedido, TurnoCaja, PrintJob } from '../../types/cafeflow.ts';

interface TurnoActual extends TurnoCaja {
  porMetodo?: Record<string, number>;
  totalPagosTurno?: number;
}

export function CajeroPage({ mode = 'panel' }: { mode?: 'panel' | 'cobrar' | 'dividir' | 'caja' }) {
  const { pedidoId } = useParams();
  const navigate = useNavigate();
  const session = useAppStore((s) => s.session);
  const currency = session?.negocio?.moneda || 'USD';
  const propinaSugPct = session?.negocio?.propinaSugeridaPct ?? 10;
  const impresionHabilitada = session?.negocio?.impresionHabilitada ?? true;
  const lastSyncEventAt = useAppStore((s) => s.lastSyncEventAt);
  const showPrintPreview = useAppStore((s) => s.showPrintPreview);

  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [turno, setTurno] = useState<TurnoActual | null>(null);
  const [tab, setTab] = useState<'por_cobrar' | 'activos' | 'pagado'>('por_cobrar');

  // Checkout state
  const [pedidoSel, setPedidoSel] = useState<Pedido | null>(null);
  const [metodo, setMetodo] = useState<'efectivo' | 'tarjeta' | 'transferencia' | 'mixto'>('efectivo');
  const [propina, setPropina] = useState('0');
  const [recibido, setRecibido] = useState('');
  const [mixEf, setMixEf] = useState('0');
  const [mixTa, setMixTa] = useState('0');
  const [mixTr, setMixTr] = useState('0');

  // Split state
  const [splitModo, setSplitModo] = useState<'items' | 'monto'>('items');
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [partes, setPartes] = useState(2);

  // Cash shift state
  const [montoInicial, setMontoInicial] = useState('150');
  const [montoContado, setMontoContado] = useState('');
  const [movTipo, setMovTipo] = useState<'ingreso' | 'retiro' | 'gasto'>('retiro');
  const [movMonto, setMovMonto] = useState('');
  const [movRef, setMovRef] = useState('');

  // Void modal
  const [voidTarget, setVoidTarget] = useState<Pedido | null>(null);
  const [voidMotivo, setVoidMotivo] = useState('');

  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [pList, t] = await Promise.all([
        apiRequest<Pedido[]>('/pedidos'),
        apiRequest<TurnoActual | null>('/caja/turno-actual'),
      ]);
      setPedidos(pList);
      setTurno(t);
      if (pedidoId) {
        const p = pList.find((x) => x.id === pedidoId) || (await apiRequest<Pedido>(`/pedidos/${pedidoId}`));
        setPedidoSel(p);
        const sugTip = p.propina > 0 ? p.propina : Math.round(p.subtotal * (propinaSugPct / 100) * 100) / 100;
        setPropina(String(sugTip));
        const totalEst = Math.round((p.subtotal + p.impuesto + sugTip) * 100) / 100;
        setRecibido(String(totalEst));
        setMixEf(String(Math.round((totalEst / 2) * 100) / 100));
        setMixTa(String(Math.round((totalEst - Math.round((totalEst / 2) * 100) / 100) * 100) / 100));
      }
    } catch {
      // ignore
    }
  }, [pedidoId, propinaSugPct]);

  useEffect(() => {
    load();
  }, [load, lastSyncEventAt]);

  const totalCobro = pedidoSel
    ? Math.round((pedidoSel.subtotal + pedidoSel.impuesto + Math.max(0, Number(propina) || 0)) * 100) / 100
    : 0;
  const cambio = metodo === 'efectivo' ? Math.max(0, (Number(recibido) || 0) - totalCobro) : 0;

  const confirmarCobro = async () => {
    if (!pedidoSel) return;
    setErrMsg('');
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        metodo,
        propina: Math.max(0, Number(propina) || 0),
      };
      if (metodo === 'efectivo') payload.recibido = Number(recibido) || totalCobro;
      if (metodo === 'mixto') {
        const detalles = [
          { metodo: 'efectivo', monto: Number(mixEf) || 0 },
          { metodo: 'tarjeta', monto: Number(mixTa) || 0 },
          { metodo: 'transferencia', monto: Number(mixTr) || 0 },
        ].filter((d) => d.monto > 0);
        payload.detalles = detalles;
      }

      const res = await apiRequest<{ pedido: Pedido; printJob: PrintJob | null }>(
        `/pedidos/${pedidoSel.id}/cobrar`,
        { method: 'POST', body: JSON.stringify(payload) }
      );
      if (impresionHabilitada && res.printJob) {
        showPrintPreview([res.printJob]);
      }
      navigate('/cajero');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'No se pudo procesar el cobro');
    } finally {
      setBusy(false);
    }
  };

  const ejecutarDivision = async () => {
    if (!pedidoSel) return;
    setErrMsg('');
    setBusy(true);
    try {
      if (splitModo === 'items') {
        await apiRequest(`/pedidos/${pedidoSel.id}/dividir`, {
          method: 'POST',
          body: JSON.stringify({ modo: 'items', itemIds: selectedItemIds }),
        });
        setMsg('Orden dividida correctamente en 2 tickets.');
        navigate('/cajero');
      } else {
        const res = await apiRequest<{ montoPorParte: number; partes: number }>(
          `/pedidos/${pedidoSel.id}/dividir`,
          { method: 'POST', body: JSON.stringify({ modo: 'monto', partes }) }
        );
        setMsg(`Cada una de las ${res.partes} personas paga ${formatMoney(res.montoPorParte, currency)}.`);
      }
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'No se pudo dividir la cuenta');
    } finally {
      setBusy(false);
    }
  };

  const abrirCaja = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg('');
    try {
      await apiRequest('/caja/abrir', {
        method: 'POST',
        body: JSON.stringify({ montoInicial: Number(montoInicial) || 0 }),
      });
      setMsg('Turno de caja abierto.');
      load();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Error al abrir caja');
    }
  };

  const registrarMovCaja = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg('');
    try {
      await apiRequest('/caja/movimiento', {
        method: 'POST',
        body: JSON.stringify({ tipo: movTipo, monto: Number(movMonto), referencia: movRef }),
      });
      setMovMonto('');
      setMovRef('');
      setMsg('Movimiento registrado en caja.');
      load();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Error al registrar movimiento');
    }
  };

  const cerrarCaja = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg('');
    try {
      const closed = await apiRequest<TurnoCaja>('/caja/cerrar', {
        method: 'POST',
        body: JSON.stringify({ montoContado: Number(montoContado) || 0 }),
      });
      setMsg(
        `Caja cerrada. Esperado: ${formatMoney(closed.montoEsperado, currency)} · Contado: ${formatMoney(closed.montoContado, currency)} · Diferencia: ${formatMoney(closed.diferencia, currency)}`
      );
      setMontoContado('');
      load();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Error al cerrar caja');
    }
  };

  const confirmarAnulacion = async () => {
    if (!voidTarget) return;
    setErrMsg('');
    try {
      await apiRequest(`/pedidos/${voidTarget.id}/anular`, {
        method: 'POST',
        body: JSON.stringify({ motivo: voidMotivo }),
      });
      setVoidTarget(null);
      setVoidMotivo('');
      setMsg('Pedido anulado y auditado. Stock devuelto si correspondía.');
      load();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Error al anular');
    }
  };

  // Turno de caja view
  if (mode === 'caja') {
    return (
      <div className="max-w-4xl space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Turno de caja y arqueo</h1>
          <p className="mt-1 text-sm text-slate-500">
            Controla la apertura, ingresos/retiros de efectivo y el cierre con diferencia.
          </p>
        </div>

        {msg && <div className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900">{msg}</div>}
        {errMsg && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">{errMsg}</div>}

        {!turno ? (
          <form onSubmit={abrirCaja} className="bg-white border border-slate-200 rounded-xl p-6 max-w-md space-y-4">
            <h2 className="font-display font-semibold text-slate-900">Abrir nuevo turno</h2>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Fondo inicial en efectivo</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={montoInicial}
                onChange={(e) => setMontoInicial(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 font-mono text-sm tabular-nums"
              />
            </div>
            <button type="submit" className="btn-accent w-full rounded-lg py-2.5 text-sm font-semibold cursor-pointer">
              Abrir caja
            </button>
          </form>
        ) : (
          <div className="grid md:grid-cols-2 gap-5">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display font-semibold text-slate-900">Turno abierto</h2>
                <span className="text-xs font-medium text-emerald-700">En curso</span>
              </div>
              <p className="text-xs text-slate-500">
                Abierto por {turno.usuarioNombre} · {formatDateTime(turno.abiertoAt)}
              </p>

              <div className="divide-y divide-slate-100 text-sm">
                <div className="py-2 flex justify-between">
                  <span className="text-slate-600">Fondo inicial</span>
                  <span className="font-mono tabular-nums">{formatMoney(turno.montoInicial, currency)}</span>
                </div>
                <div className="py-2 flex justify-between">
                  <span className="text-slate-600">Efectivo esperado en cajón</span>
                  <span className="font-mono font-semibold tabular-nums text-slate-900">
                    {formatMoney(turno.montoEsperado, currency)}
                  </span>
                </div>
                <div className="py-2 flex justify-between">
                  <span className="text-slate-600">Total cobrado en el turno</span>
                  <span className="font-mono tabular-nums">{formatMoney(turno.totalPagosTurno, currency)}</span>
                </div>
              </div>

              <form onSubmit={cerrarCaja} className="pt-3 border-t border-slate-200 space-y-3">
                <label className="block text-xs font-medium text-slate-700">Efectivo contado físicamente</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={montoContado}
                  onChange={(e) => setMontoContado(e.target.value)}
                  placeholder={String(turno.montoEsperado ?? 0)}
                  className="w-full rounded-lg border border-slate-200 px-3.5 py-2 font-mono text-sm tabular-nums"
                />
                <button type="submit" className="w-full rounded-lg bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer">
                  Cerrar turno y registrar arqueo
                </button>
              </form>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h2 className="font-display font-semibold text-slate-900">Movimiento manual</h2>
              <form onSubmit={registrarMovCaja} className="space-y-3">
                <div className="grid grid-cols-3 gap-1.5">
                  {(['ingreso', 'retiro', 'gasto'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setMovTipo(t)}
                      className={`py-2 rounded-lg text-xs font-medium capitalize cursor-pointer ${
                        movTipo === t ? 'bg-slate-900 text-white' : 'border border-slate-200 text-slate-600'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={movMonto}
                  onChange={(e) => setMovMonto(e.target.value)}
                  placeholder="Monto"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums"
                />
                <input
                  required
                  value={movRef}
                  onChange={(e) => setMovRef(e.target.value)}
                  placeholder="Referencia o motivo"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
                <button type="submit" className="btn-accent w-full rounded-lg py-2 text-xs font-semibold cursor-pointer">
                  Registrar movimiento
                </button>
              </form>

              <div className="pt-3 border-t border-slate-100 space-y-2 max-h-48 overflow-y-auto">
                {(turno.movimientos || []).map((m) => (
                  <div key={m.id} className="flex justify-between text-xs">
                    <span className="text-slate-600 truncate">
                      {m.tipo} · {m.referencia || '-'}
                    </span>
                    <span className="font-mono tabular-nums font-medium text-slate-900 shrink-0">
                      {formatMoney(m.monto, currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Split bill view
  if (mode === 'dividir' && pedidoSel) {
    return (
      <div className="max-w-2xl space-y-5">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/cajero')}
            className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              Dividir cuenta · Mesa {pedidoSel.mesaNumero} (#{pedidoSel.codigoCorto})
            </h1>
            <p className="text-xs text-slate-500">Total actual: {formatMoney(pedidoSel.total, currency)}</p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
            <button
              onClick={() => setSplitModo('items')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                splitModo === 'items' ? 'bg-white text-slate-900' : 'text-slate-600'
              }`}
            >
              Por ítems
            </button>
            <button
              onClick={() => setSplitModo('monto')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                splitModo === 'monto' ? 'bg-white text-slate-900' : 'text-slate-600'
              }`}
            >
              Partes iguales
            </button>
          </div>

          {splitModo === 'items' ? (
            <div className="space-y-2">
              <p className="text-xs text-slate-500">Selecciona los ítems que pasarán a una nueva orden independiente:</p>
              {(pedidoSel.items || []).map((it) => {
                const checked = selectedItemIds.includes(it.id);
                return (
                  <label
                    key={it.id}
                    className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 cursor-pointer ${
                      checked ? 'border-teal-600 bg-teal-50/60' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedItemIds((prev) =>
                            checked ? prev.filter((x) => x !== it.id) : [...prev, it.id]
                          )
                        }
                      />
                      <span className="text-sm text-slate-900">
                        {it.cantidad}x {it.nombreSnapshot}
                      </span>
                    </div>
                    <span className="font-mono text-sm tabular-nums">
                      {formatMoney(it.precioSnapshot * it.cantidad, currency)}
                    </span>
                  </label>
                );
              })}
            </div>
          ) : (
            <div className="space-y-3">
              <label className="block text-xs font-medium text-slate-700">Número de personas</label>
              <input
                type="number"
                min={2}
                max={10}
                value={partes}
                onChange={(e) => setPartes(Number(e.target.value) || 2)}
                className="w-32 rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums"
              />
              <p className="text-sm text-slate-700">
                Total por persona:{' '}
                <strong className="font-mono tabular-nums">{formatMoney(pedidoSel.total / Math.max(2, partes), currency)}</strong>
              </p>
            </div>
          )}

          {errMsg && <p className="text-xs text-red-700">{errMsg}</p>}
          {msg && <p className="text-xs text-teal-800">{msg}</p>}

          <button
            disabled={busy}
            onClick={ejecutarDivision}
            className="btn-accent rounded-lg px-5 py-2.5 text-sm font-semibold cursor-pointer"
          >
            {splitModo === 'items' ? 'Separar en nueva orden' : 'Calcular división'}
          </button>
        </div>
      </div>
    );
  }

  // Checkout view
  if (mode === 'cobrar' && pedidoSel) {
    return (
      <div className="max-w-3xl space-y-5">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/cajero')}
            className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              Cobrar Mesa {pedidoSel.mesaNumero} · Orden #{pedidoSel.codigoCorto}
            </h1>
            <p className="text-xs text-slate-500">
              Al confirmar el pago se descuenta el stock y se registra el movimiento en caja si aplica.
            </p>
          </div>
        </div>

        {!turno && session?.negocio?.requiereTurnoAbierto && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-center justify-between gap-4 text-xs text-amber-900">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>La caja está cerrada. Abre un turno antes de cobrar.</span>
            </div>
            <Link to="/cajero/caja/cerrar" className="font-semibold underline whitespace-nowrap">
              Abrir caja
            </Link>
          </div>
        )}

        <div className="grid md:grid-cols-12 gap-5 items-start">
          <div className="md:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Resumen de orden</h2>
            <div className="divide-y divide-slate-100">
              {(pedidoSel.items || []).map((it) => (
                <div key={it.id} className="py-2 flex justify-between text-xs">
                  <span className="text-slate-700">
                    {it.cantidad}x {it.nombreSnapshot}
                  </span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {formatMoney(it.precioSnapshot * it.cantidad, currency)}
                  </span>
                </div>
              ))}
            </div>
            <div className="pt-2 border-t border-slate-200 space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">{formatMoney(pedidoSel.subtotal, currency)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Impuesto</span>
                <span className="font-mono tabular-nums">{formatMoney(pedidoSel.impuesto, currency)}</span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>Propina (sug. {propinaSugPct}%)</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={propina}
                  onChange={(e) => setPropina(e.target.value)}
                  className="w-24 rounded-md border border-slate-200 px-2 py-1 text-right font-mono tabular-nums text-slate-900"
                />
              </div>
              <div className="flex justify-between text-base font-bold text-slate-900 pt-2 border-t border-slate-200">
                <span>Total a cobrar</span>
                <span className="font-mono tabular-nums">{formatMoney(totalCobro, currency)}</span>
              </div>
            </div>
          </div>

          <div className="md:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div>
              <p className="text-xs font-medium text-slate-700 mb-2">Método de pago</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    { key: 'efectivo', label: 'Efectivo', icon: Banknote },
                    { key: 'tarjeta', label: 'Tarjeta', icon: CreditCard },
                    { key: 'transferencia', label: 'Transfer.', icon: ArrowLeftRight },
                    { key: 'mixto', label: 'Mixto', icon: Scissors },
                  ] as const
                ).map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => setMetodo(m.key)}
                      className={`rounded-lg border py-3 px-2 flex flex-col items-center gap-1.5 text-xs font-medium cursor-pointer ${
                        metodo === m.key
                          ? 'border-teal-700 bg-teal-50 text-teal-900'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {metodo === 'efectivo' && (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Monto recibido</label>
                  <input
                    type="number"
                    step="0.01"
                    value={recibido}
                    onChange={(e) => setRecibido(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 font-mono text-lg font-semibold tabular-nums"
                  />
                </div>
                <div className="flex justify-between items-center rounded-lg bg-slate-50 px-4 py-3 text-sm">
                  <span className="text-slate-600">Cambio a devolver</span>
                  <span className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                    {formatMoney(cambio, currency)}
                  </span>
                </div>
              </div>
            )}

            {metodo === 'mixto' && (
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Efectivo</label>
                  <input
                    type="number"
                    step="0.01"
                    value={mixEf}
                    onChange={(e) => setMixEf(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-2 font-mono text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Tarjeta</label>
                  <input
                    type="number"
                    step="0.01"
                    value={mixTa}
                    onChange={(e) => setMixTa(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-2 font-mono text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Transferencia</label>
                  <input
                    type="number"
                    step="0.01"
                    value={mixTr}
                    onChange={(e) => setMixTr(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-2 font-mono text-sm tabular-nums"
                  />
                </div>
              </div>
            )}

            {errMsg && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                {errMsg}
              </div>
            )}

            <button
              disabled={busy}
              onClick={confirmarCobro}
              className="btn-accent w-full rounded-xl py-3.5 text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              {busy ? 'Procesando pago…' : `Confirmar cobro · ${formatMoney(totalCobro, currency)}`}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Cashier panel list
  const visible = pedidos.filter((p) => {
    if (tab === 'por_cobrar') return p.estado === 'por_cobrar' || p.estado === 'listo';
    if (tab === 'activos') return ['abierto', 'enviado', 'preparando', 'listo', 'por_cobrar'].includes(p.estado);
    return p.estado === 'pagado' || p.estado === 'anulado';
  });

  const canVoid = session?.usuario.rol === 'admin' || session?.usuario.rol === 'gerente';

  return (
    <div className="max-w-6xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Panel de caja</h1>
          <p className="mt-1 text-sm text-slate-500">
            {turno
              ? `Turno abierto · Esperado: ${formatMoney(turno.montoEsperado, currency)}`
              : 'Sin turno de caja abierto'}
          </p>
        </div>
        <Link
          to="/cajero/caja/cerrar"
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 self-start"
        >
          <Wallet className="w-4 h-4" />
          {turno ? 'Arqueo / cerrar caja' : 'Abrir caja'}
        </Link>
      </div>

      {msg && <div className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900">{msg}</div>}
      {errMsg && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">{errMsg}</div>}

      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        {(
          [
            { key: 'por_cobrar', label: 'Por cobrar' },
            { key: 'activos', label: 'Todos los activos' },
            { key: 'pagado', label: 'Historial' },
          ] as const
        ).map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
              tab === t.key ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
        {visible.length === 0 ? (
          <div className="md:col-span-2 lg:col-span-3 bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
            No hay órdenes en esta vista.
          </div>
        ) : (
          visible.map((p) => (
            <div key={p.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-display font-bold text-slate-900">Mesa {p.mesaNumero}</span>
                  <span className="text-xs text-slate-500">{ESTADO_PEDIDO_LABEL[p.estado]}</span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  #{p.codigoCorto} · {p.origen === 'qr_cliente' ? 'QR' : p.meseroNombre || 'Mesero'} · {formatRelative(p.createdAt)}
                </p>
                <div className="mt-3 pt-3 border-t border-slate-100 space-y-1 text-xs text-slate-600">
                  {(p.items || []).slice(0, 4).map((it) => (
                    <div key={it.id} className="flex justify-between gap-2">
                      <span className="truncate">{it.cantidad}x {it.nombreSnapshot}</span>
                      <span className="font-mono tabular-nums">{formatMoney(it.precioSnapshot * it.cantidad, currency)}</span>
                    </div>
                  ))}
                  {(p.items || []).length > 4 && (
                    <p className="text-slate-400">+{p.items!.length - 4} productos más</p>
                  )}
                </div>
              </div>

              <div className="space-y-3 pt-3 border-t border-slate-200">
                <div className="flex justify-between items-baseline">
                  <span className="text-xs text-slate-500">Total</span>
                  <span className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                    {formatMoney(p.total, currency)}
                  </span>
                </div>
                {p.estado !== 'pagado' && p.estado !== 'anulado' ? (
                  <div className="flex gap-2">
                    <Link
                      to={`/cajero/cobrar/${p.id}`}
                      className="btn-accent flex-1 rounded-lg py-2 text-xs font-semibold text-center"
                    >
                      Cobrar
                    </Link>
                    <Link
                      to={`/cajero/dividir/${p.id}`}
                      className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      title="Dividir cuenta"
                    >
                      Dividir
                    </Link>
                    {canVoid && (
                      <button
                        onClick={() => setVoidTarget(p)}
                        className="rounded-lg border border-red-200 px-2.5 py-2 text-red-600 hover:bg-red-50 cursor-pointer"
                        title="Anular"
                      >
                        <Ban className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ) : (
                  canVoid && p.estado === 'pagado' && (
                    <button
                      onClick={() => setVoidTarget(p)}
                      className="w-full rounded-lg border border-red-200 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      Anular y devolver stock
                    </button>
                  )
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Void modal */}
      {voidTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="font-display font-semibold text-slate-900">
              Anular orden #{voidTarget.codigoCorto}
            </h3>
            <p className="text-xs text-slate-500">
              Esta acción queda registrada en auditoría. Si ya estaba pagada, se ejecuta devolución de stock.
            </p>
            <textarea
              required
              rows={3}
              value={voidMotivo}
              onChange={(e) => setVoidMotivo(e.target.value)}
              placeholder="Motivo obligatorio de anulación…"
              className="w-full rounded-lg border border-slate-200 p-3 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setVoidTarget(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium cursor-pointer"
              >
                Cancelar
              </button>
              <button
                disabled={voidMotivo.trim().length < 3}
                onClick={confirmarAnulacion}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
              >
                Confirmar anulación
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
