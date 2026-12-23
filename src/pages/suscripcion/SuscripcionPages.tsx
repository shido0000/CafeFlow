import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Check, FileDown, ShieldAlert } from 'lucide-react';
import { apiRequest, downloadFile } from '../../lib/api.ts';
import { useAppStore } from '../../store/useAppStore.ts';
import { formatDateShort, formatMoney } from '../../lib/format.ts';
import type { Plan, Suscripcion, PagoSuscripcion } from '../../types/cafeflow.ts';

interface ActualResponse {
  suscripcion: Suscripcion | null;
  uso: Record<string, number>;
  datosBancarios: { banco: string; cuenta: string; titular: string; moneda: string };
}

export function SuscripcionPage({ mode = 'actual' }: { mode?: 'actual' | 'planes' | 'manual' | 'paypal' | 'historial' | 'bloqueado' }) {
  const [searchParams] = useSearchParams();
  const session = useAppStore((s) => s.session);
  const updateSuscripcion = useAppStore((s) => s.updateSuscripcion);
  const [actual, setActual] = useState<ActualResponse | null>(null);
  const [planes, setPlanes] = useState<Plan[]>([]);
  const [pagos, setPagos] = useState<PagoSuscripcion[]>([]);
  const [moneda, setMoneda] = useState(session?.negocio?.moneda || 'USD');
  const [planSelId, setPlanSelId] = useState('');
  const [metodoManual, setMetodoManual] = useState<'transferencia' | 'efectivo'>('transferencia');
  const [notas, setNotas] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [a, pl, pg] = await Promise.all([
        apiRequest<ActualResponse>('/suscripcion/actual'),
        apiRequest<Plan[]>('/suscripcion/planes'),
        apiRequest<PagoSuscripcion[]>('/suscripcion/historial-pagos'),
      ]);
      setActual(a);
      setPlanes(pl);
      setPagos(pg);
      if (a.suscripcion) updateSuscripcion(a.suscripcion);
      if (!planSelId && pl[0]) setPlanSelId(a.suscripcion?.planId || pl[1]?.id || pl[0].id);
    } catch {
      // ignore
    }
  }, [planSelId, updateSuscripcion]);

  useEffect(() => {
    load();
  }, [load]);

  // Capture PayPal return automatically
  useEffect(() => {
    if (mode !== 'paypal') return;
    const token = searchParams.get('token');
    if (!token) return;
    setBusy(true);
    apiRequest<{ ok: boolean; suscripcion: Suscripcion }>('/suscripcion/paypal/capturar', {
      method: 'POST',
      body: JSON.stringify({ orderId: token }),
    })
      .then((res) => {
        updateSuscripcion(res.suscripcion);
        setMsg('Pago PayPal confirmado. Tu suscripción ya está activa.');
        load();
      })
      .catch((e) => setErr(e instanceof Error ? e.message : 'Error capturando pago PayPal'))
      .finally(() => setBusy(false));
  }, [mode, searchParams, load, updateSuscripcion]);

  const iniciarPaypal = async (planId: string) => {
    setErr('');
    setBusy(true);
    try {
      const res = await apiRequest<{ approvalUrl: string; sandboxSimulated: boolean }>(
        '/suscripcion/paypal/iniciar',
        { method: 'POST', body: JSON.stringify({ planId, moneda }) }
      );
      window.location.href = res.approvalUrl;
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Error iniciando PayPal');
      setBusy(false);
    }
  };

  const enviarManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    setBusy(true);
    try {
      await apiRequest('/suscripcion/solicitar', {
        method: 'POST',
        body: JSON.stringify({ planId: planSelId, metodo: metodoManual, notas }),
      });
      setMsg('Solicitud enviada. El administrador de plataforma la aprobará pronto.');
      setNotas('');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo enviar la solicitud');
    } finally {
      setBusy(false);
    }
  };

  if (mode === 'bloqueado') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-red-600 mx-auto" />
          <h1 className="font-display text-2xl font-bold text-slate-900">Suscripción requerida</h1>
          <p className="text-sm text-slate-600">
            Tu suscripción se encuentra suspendida. Renueva tu plan para reactivar el acceso operativo de tu negocio.
          </p>
          <div className="flex flex-col gap-2 pt-2">
            <Link to="/suscripcion/planes" className="btn-accent rounded-lg py-2.5 text-sm font-semibold">
              Ver planes y renovar
            </Link>
            <Link to="/suscripcion/pago-manual" className="rounded-lg border border-slate-200 py-2.5 text-sm font-medium text-slate-700">
              Reportar pago manual
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Suscripción y facturación</h1>
          <p className="mt-1 text-sm text-slate-500">Gestiona tu plan, métodos de pago multi-moneda y facturas PDF.</p>
        </div>
        <div className="flex flex-wrap gap-1 p-1 bg-slate-200/70 rounded-lg self-start text-xs font-medium">
          <Link to="/suscripcion" className={`px-3 py-1.5 rounded-md ${mode === 'actual' ? 'bg-white text-slate-900' : 'text-slate-600'}`}>Estado</Link>
          <Link to="/suscripcion/planes" className={`px-3 py-1.5 rounded-md ${mode === 'planes' ? 'bg-white text-slate-900' : 'text-slate-600'}`}>Planes</Link>
          <Link to="/suscripcion/pago-manual" className={`px-3 py-1.5 rounded-md ${mode === 'manual' ? 'bg-white text-slate-900' : 'text-slate-600'}`}>Pago manual</Link>
          <Link to="/suscripcion/historial" className={`px-3 py-1.5 rounded-md ${mode === 'historial' ? 'bg-white text-slate-900' : 'text-slate-600'}`}>Facturas</Link>
        </div>
      </div>

      {msg && <div className="rounded-xl border border-teal-200 bg-teal-50 p-4 text-sm text-teal-900">{msg}</div>}
      {err && <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{err}</div>}

      {mode === 'paypal' && (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
          <p className="text-sm text-slate-700">{busy ? 'Confirmando captura en PayPal…' : msg || 'Estado de orden PayPal actualizado.'}</p>
          <Link to="/suscripcion" className="btn-accent mt-4 inline-block rounded-lg px-5 py-2 text-xs font-semibold">
            Ver estado de suscripción
          </Link>
        </div>
      )}

      {mode === 'actual' && actual?.suscripcion && (
        <div className="grid md:grid-cols-2 gap-5">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <p className="text-xs text-slate-500">Plan actual</p>
            <h2 className="font-display text-2xl font-bold text-slate-900">{actual.suscripcion.plan?.nombre}</h2>
            <p className="text-sm text-slate-600">
              Estado: <strong className="capitalize">{actual.suscripcion.estado.replace('_', ' ')}</strong>
              {actual.suscripcion.esTrial ? ' · Prueba gratuita' : ''}
            </p>
            {actual.suscripcion.periodoFin && (
              <p className="text-xs text-slate-500">
                Vigencia hasta {formatDateShort(actual.suscripcion.periodoFin)} ({Math.max(0, actual.suscripcion.diasRestantes ?? 0)} días restantes)
              </p>
            )}
            <div className="pt-3 flex gap-2">
              <Link to="/suscripcion/planes" className="btn-accent rounded-lg px-4 py-2 text-xs font-semibold">Cambiar plan</Link>
              <Link to="/suscripcion/historial" className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700">Ver facturas</Link>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h3 className="font-display text-sm font-semibold text-slate-900">Uso contra límites del plan</h3>
            {(
              [
                ['max_sucursales', 'Sucursales'],
                ['max_mesas', 'Mesas activas'],
                ['max_productos', 'Productos'],
                ['max_usuarios', 'Usuarios'],
              ] as const
            ).map(([key, label]) => {
              const usado = actual.uso[key] ?? 0;
              const limite = actual.suscripcion?.plan?.limitesJson?.[key];
              return (
                <div key={key} className="flex justify-between text-xs py-1.5 border-b border-slate-100 last:border-0">
                  <span className="text-slate-600">{label}</span>
                  <span className="font-mono tabular-nums font-medium text-slate-900">
                    {usado} / {limite === null || limite === undefined ? 'Ilimitado' : limite}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {mode === 'planes' && (
        <div className="space-y-4">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
            {['USD', 'EUR', 'MXN', 'CUP'].map((m) => (
              <button
                key={m}
                onClick={() => setMoneda(m)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  moneda === m ? 'bg-white text-slate-900' : 'text-slate-600'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {planes.map((plan) => {
              const precio = plan.precios?.find((p) => p.moneda === moneda);
              return (
                <div key={plan.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
                  <div>
                    <h3 className="font-display font-bold text-slate-900">{plan.nombre}</h3>
                    <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                      {precio ? formatMoney(precio.monto, moneda) : 'N/D'}
                    </p>
                    <p className="text-xs text-slate-500">
                      {plan.tipoPeriodo === 'unico' ? 'Pago único' : `Por ${plan.tipoPeriodo}`}
                    </p>
                    <ul className="mt-4 space-y-1.5 text-xs text-slate-600">
                      <li className="flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-teal-700" />Mesas: {plan.limitesJson.max_mesas ?? 'Ilimitadas'}</li>
                      <li className="flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-teal-700" />Productos: {plan.limitesJson.max_productos}</li>
                      {plan.featuresJson.qr_cliente && <li className="flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-teal-700" />Menú QR y Cocina</li>}
                      {plan.featuresJson.offline && <li className="flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-teal-700" />Modo Offline-first</li>}
                    </ul>
                  </div>
                  <div className="space-y-2">
                    <button
                      disabled={!precio || busy}
                      onClick={() => iniciarPaypal(plan.id)}
                      className="btn-accent w-full rounded-lg py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      Pagar con PayPal
                    </button>
                    <Link
                      to="/suscripcion/pago-manual"
                      className="block text-center rounded-lg border border-slate-200 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Transferencia / efectivo
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {mode === 'manual' && (
        <div className="grid md:grid-cols-2 gap-5">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h2 className="font-display font-semibold text-slate-900">Datos para transferencia</h2>
            <div className="text-sm text-slate-600 space-y-1.5">
              <p><strong>Banco:</strong> {actual?.datosBancarios.banco}</p>
              <p><strong>Cuenta:</strong> <span className="font-mono">{actual?.datosBancarios.cuenta}</span></p>
              <p><strong>Titular:</strong> {actual?.datosBancarios.titular}</p>
              <p><strong>Moneda base del negocio:</strong> {session?.negocio.moneda}</p>
            </div>
          </div>

          <form onSubmit={enviarManual} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="font-display font-semibold text-slate-900">Registrar solicitud</h2>
            <select value={planSelId} onChange={(e) => setPlanSelId(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
              {planes.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
            <select value={metodoManual} onChange={(e) => setMetodoManual(e.target.value as 'transferencia' | 'efectivo')} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
              <option value="transferencia">Transferencia bancaria</option>
              <option value="efectivo">Efectivo</option>
            </select>
            <textarea
              required
              rows={3}
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              placeholder="Número de referencia o comprobante…"
              className="w-full rounded-lg border border-slate-200 p-3 text-sm"
            />
            <button disabled={busy} type="submit" className="btn-accent w-full rounded-lg py-2.5 text-sm font-semibold cursor-pointer">
              Enviar solicitud de activación
            </button>
          </form>
        </div>
      )}

      {mode === 'historial' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-xs text-slate-500">
                <th className="py-3 px-5 font-medium">Fecha</th>
                <th className="py-3 px-5 font-medium">Plan</th>
                <th className="py-3 px-5 font-medium">Método</th>
                <th className="py-3 px-5 font-medium text-right">Monto</th>
                <th className="py-3 px-5 font-medium text-right">Factura PDF</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagos.length === 0 ? (
                <tr><td colSpan={5} className="py-8 text-center text-xs text-slate-500">Aún no hay pagos registrados.</td></tr>
              ) : (
                pagos.map((p) => (
                  <tr key={p.id}>
                    <td className="py-3 px-5 text-xs text-slate-600">{formatDateShort(p.createdAt)}</td>
                    <td className="py-3 px-5 font-medium text-slate-900">{p.planNombre}</td>
                    <td className="py-3 px-5 text-xs uppercase text-slate-600">{p.metodo}</td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums">{formatMoney(p.monto, p.moneda)}</td>
                    <td className="py-3 px-5 text-right">
                      <button
                        onClick={() => downloadFile(`/suscripcion/pagos/${p.id}/invoice.pdf`, `factura-${p.numeroFactura || p.id}.pdf`)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <FileDown className="w-3.5 h-3.5" />
                        PDF
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
