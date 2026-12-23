import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  WifiOff,
  RefreshCw,
  AlertTriangle,
  Download,
  Printer,
  X,
  UserCheck,
  CheckCircle2,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore.ts';
import { usePWAInstall } from '../lib/hooks/usePWAInstall.ts';
import { formatMoney, formatDateTime } from '../lib/format.ts';
import { apiRequest } from '../lib/api.ts';
import { flushSyncQueue } from '../lib/sync/worker.ts';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOS, setShowIOS] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        onClick={install}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
        {compact ? 'Instalar' : 'Instalar app'}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          onClick={() => setShowIOS(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Instalar en iOS
        </button>
        {showIOS && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
            <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6">
              <h3 className="text-base font-semibold text-slate-900">Instalar CafeFlow en iPhone / iPad</h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                1. Pulsa el botón <strong>Compartir</strong> en la barra de Safari.<br />
                2. Desplázate y elige <strong>Añadir a pantalla de inicio</strong>.
              </p>
              <button
                onClick={() => setShowIOS(false)}
                className="mt-5 w-full rounded-lg bg-slate-900 py-2.5 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function SyncIndicator() {
  const isOnline = useAppStore((s) => s.isOnline);
  const pendingCount = useAppStore((s) => s.pendingSyncCount);
  const isSyncing = useAppStore((s) => s.isSyncing);

  if (isOnline && pendingCount === 0 && !isSyncing) {
    return null;
  }

  return (
    <button
      onClick={() => flushSyncQueue()}
      title="Sincronizar cola local"
      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 whitespace-nowrap shrink-0 cursor-pointer"
    >
      {!isOnline ? (
        <>
          <WifiOff className="w-3.5 h-3.5" />
          <span>Sin conexión · {pendingCount} pendientes</span>
        </>
      ) : isSyncing ? (
        <>
          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          <span>Sincronizando…</span>
        </>
      ) : (
        <>
          <RefreshCw className="w-3.5 h-3.5" />
          <span>{pendingCount} pendientes</span>
        </>
      )}
    </button>
  );
}

export function OfflineBanner() {
  const isOnline = useAppStore((s) => s.isOnline);
  const pendingCount = useAppStore((s) => s.pendingSyncCount);
  if (isOnline) return null;

  return (
    <div className="no-print border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 flex items-center justify-center gap-2">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>
        Sin conexión a internet. Los pedidos y cobros se guardan en el dispositivo
        {pendingCount > 0 ? ` (${pendingCount} pendientes de sincronizar)` : ''}.
      </span>
    </div>
  );
}

export function ImpersonationBar() {
  const session = useAppStore((s) => s.session);
  const exitImpersonation = useAppStore((s) => s.exitImpersonation);
  const navigate = useNavigate();

  if (!session?.usuario?.impersonatedBy) return null;

  const handleExit = async () => {
    try {
      const logId = session.usuario.impersonationLogId;
      const returnSuper = exitImpersonation();
      if (logId && returnSuper) {
        await apiRequest(`/admin-plataforma/impersonacion/${logId}/finalizar`, {
          method: 'POST',
          superAuth: true,
        }).catch(() => undefined);
      }
      navigate(returnSuper ? '/admin-plataforma/negocios' : '/admin-plataforma/login');
    } catch {
      navigate('/admin-plataforma/login');
    }
  };

  return (
    <div className="no-print border-b border-slate-800 bg-slate-900 text-white px-4 py-2 text-xs flex items-center justify-between gap-4">
      <div className="flex items-center gap-2 min-w-0">
        <UserCheck className="w-3.5 h-3.5 shrink-0 text-teal-300" />
        <span className="truncate">
          Estás impersonando a <strong>{session.negocio.nombre}</strong> como {session.usuario.email} (Super admin: {session.usuario.impersonatedBy})
        </span>
      </div>
      <button
        onClick={handleExit}
        className="rounded-md bg-white/15 hover:bg-white/25 px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
      >
        Salir
      </button>
    </div>
  );
}

export function SuscripcionBanner() {
  const sub = useAppStore((s) => s.session?.suscripcion);
  if (!sub) return null;

  if (sub.estado === 'vencida') {
    return (
      <div className="no-print border-b border-red-200 bg-red-50 px-4 py-2 text-xs text-red-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>
            Tu suscripción ({sub.plan?.nombre}) está vencida. Estás en periodo de gracia ({sub.graciaDiasEfectivos} días).
          </span>
        </div>
        <Link to="/suscripcion/planes" className="font-semibold underline whitespace-nowrap">
          Renovar ahora
        </Link>
      </div>
    );
  }

  if (sub.estado === 'pendiente_pago') {
    return (
      <div className="no-print border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
        <span>Tu suscripción ({sub.plan?.nombre}) está pendiente de confirmación de pago.</span>
        <Link to="/suscripcion/pago-manual" className="font-semibold underline whitespace-nowrap">
          Completar pago
        </Link>
      </div>
    );
  }

  if (sub.esTrial && sub.diasRestantes !== null && sub.diasRestantes !== undefined) {
    return (
      <div className="no-print border-b border-sky-200 bg-sky-50 px-4 py-1.5 text-xs text-sky-900 flex flex-wrap items-center justify-between gap-2">
        <span>
          Prueba gratuita del plan <strong>{sub.plan?.nombre}</strong> · Te quedan <strong>{Math.max(0, sub.diasRestantes)} días</strong>
        </span>
        <Link to="/suscripcion/planes" className="font-semibold underline whitespace-nowrap">
          Ver planes
        </Link>
      </div>
    );
  }

  return null;
}

export function PrintPreviewModal() {
  const jobs = useAppStore((s) => s.printModalJobs);
  const close = useAppStore((s) => s.closePrintPreview);
  const currency = useAppStore((s) => s.session?.negocio?.moneda || 'USD');

  if (!jobs || jobs.length === 0) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-lg max-h-[88vh] flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Printer className="w-4 h-4 text-slate-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              Vista previa térmica ({jobs.length} {jobs.length === 1 ? 'ticket' : 'tickets'})
            </h3>
          </div>
          <button
            onClick={close}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 space-y-5 bg-slate-50">
          {jobs.map((job) => (
            <div
              key={job.id}
              className="mx-auto max-w-[320px] rounded-lg border border-dashed border-slate-300 bg-white p-4 font-mono text-xs text-slate-800 space-y-2.5"
            >
              <div className="text-center border-b border-dashed border-slate-300 pb-2">
                <p className="font-bold text-sm">{job.negocioNombre}</p>
                <p className="text-slate-600">{job.titulo}</p>
                <p className="text-[11px] text-slate-500">
                  {job.impresoraNombre} · {job.impresoraDireccion}
                </p>
              </div>
              <div className="flex justify-between text-[11px] text-slate-600">
                <span>Orden #{job.codigoCorto}</span>
                <span>Mesa {job.mesaNumero || '-'}</span>
              </div>
              <div className="text-[11px] text-slate-500">
                {formatDateTime(job.timestamp)}
                {job.meseroNombre ? ` · ${job.meseroNombre}` : ''}
              </div>
              <div className="border-t border-b border-dashed border-slate-300 py-2 space-y-1.5">
                {job.items.map((it, idx) => (
                  <div key={idx}>
                    <div className="flex justify-between gap-2">
                      <span>
                        {it.cantidad}x {it.nombre}
                      </span>
                      {job.tipo === 'recibo' && (
                        <span className="tabular-nums">{formatMoney(it.precio * it.cantidad, currency)}</span>
                      )}
                    </div>
                    {it.modificadores.length > 0 && (
                      <p className="pl-3 text-[11px] text-slate-500">+ {it.modificadores.join(', ')}</p>
                    )}
                    {it.notas && (
                      <p className="pl-3 text-[11px] italic text-slate-600">Nota: {it.notas}</p>
                    )}
                  </div>
                ))}
              </div>
              {job.tipo === 'recibo' && (
                <div className="space-y-1 text-[11px]">
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span className="tabular-nums">{formatMoney(job.subtotal, currency)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Impuesto</span>
                    <span className="tabular-nums">{formatMoney(job.impuesto, currency)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Propina</span>
                    <span className="tabular-nums">{formatMoney(job.propina, currency)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-xs pt-1 border-t border-slate-200">
                    <span>TOTAL</span>
                    <span className="tabular-nums">{formatMoney(job.total, currency)}</span>
                  </div>
                  <div className="pt-1 text-slate-600">
                    Método: {job.metodoPago?.toUpperCase()}
                    {job.recibido != null ? ` · Recibido: ${formatMoney(job.recibido, currency)}` : ''}
                    {job.cambio != null ? ` · Cambio: ${formatMoney(job.cambio, currency)}` : ''}
                  </div>
                  {job.footer && <p className="pt-2 text-center text-[11px] text-slate-500">{job.footer}</p>}
                </div>
              )}
              <div className="flex items-center justify-center gap-1.5 pt-1 text-[11px] text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Enviado a cola ESC/POS</span>
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3 bg-white">
          <button
            onClick={() => window.print()}
            className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Imprimir navegador
          </button>
          <button
            onClick={close}
            className="btn-accent rounded-lg px-4 py-2 text-xs font-medium cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
