import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { apiRequest } from '../../lib/api.ts';
import { useAppStore } from '../../store/useAppStore.ts';
import { formatMoney } from '../../lib/format.ts';

interface VentasReport {
  totalVentas: number;
  totalPropinas: number;
  ordenesPagadas: number;
  ticketPromedio: number;
  ordenesPorCobrar: number;
  bajoStock: number;
  topProductos: { nombre: string; cantidad: number; total: number }[];
  porMetodo: { metodo: string; monto: number }[];
  ventasPorHora: { hora: string; total: number }[];
}

export function AdminDashboardPage({ title = 'Resumen del negocio' }: { title?: string }) {
  const session = useAppStore((s) => s.session);
  const lastSyncEventAt = useAppStore((s) => s.lastSyncEventAt);
  const currency = session?.negocio?.moneda || 'USD';
  const [data, setData] = useState<VentasReport | null>(null);

  useEffect(() => {
    apiRequest<VentasReport>('/reportes/ventas')
      .then(setData)
      .catch(() => undefined);
  }, [lastSyncEventAt]);

  return (
    <div className="max-w-6xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">{title}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {session?.negocio.nombre} · Indicadores en vivo de la sucursal seleccionada.
          </p>
        </div>
        <div className="flex gap-2">
          <Link to="/mesero" className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
            Ir a mesas
          </Link>
          <Link to="/cajero" className="btn-accent rounded-lg px-3.5 py-2 text-xs font-medium">
            Abrir caja
          </Link>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Ventas pagadas</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatMoney(data?.totalVentas ?? 0, currency)}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {data?.ordenesPagadas ?? 0} órdenes · Propinas {formatMoney(data?.totalPropinas ?? 0, currency)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Ticket promedio</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatMoney(data?.ticketPromedio ?? 0, currency)}
          </p>
          <p className="mt-1 text-xs text-slate-400">Por orden cobrada</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Por cobrar ahora</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {data?.ordenesPorCobrar ?? 0}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            <Link to="/cajero" className="underline hover:text-slate-700">Ver en caja</Link>
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Alertas bajo stock</p>
          <p className={`mt-2 font-mono text-2xl font-bold tabular-nums ${(data?.bajoStock ?? 0) > 0 ? 'text-amber-700' : 'text-slate-900'}`}>
            {data?.bajoStock ?? 0}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            <Link to="/admin/inventario" className="underline hover:text-slate-700">Revisar inventario</Link>
          </p>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-5">
        {/* Bar Chart */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="font-display text-sm font-semibold text-slate-900 mb-4">Ventas por franja horaria</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.ventasPorHora || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="hora" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(v) => formatMoney(Number(v), currency)}
                  contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }}
                />
                <Bar dataKey="total" fill="var(--accent, #0f766e)" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Payment breakdown */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="font-display text-sm font-semibold text-slate-900">Por método de pago</h2>
          <div className="space-y-3">
            {(data?.porMetodo || []).map((m) => {
              const pct = (data?.totalVentas || 0) > 0 ? Math.round((m.monto / data!.totalVentas) * 100) : 0;
              return (
                <div key={m.metodo} className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="capitalize text-slate-700">{m.metodo}</span>
                    <span className="font-mono tabular-nums text-slate-900 font-medium">
                      {formatMoney(m.monto, currency)} · {pct}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${pct}%`, backgroundColor: 'var(--accent, #0f766e)' }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Top Products Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="font-display text-sm font-semibold text-slate-900">Productos más vendidos</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-xs text-slate-500">
                <th className="py-3 px-5 font-medium">Producto</th>
                <th className="py-3 px-5 font-medium text-right">Cantidad</th>
                <th className="py-3 px-5 font-medium text-right">Ingresos</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.topProductos || []).length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-8 text-center text-xs text-slate-500">
                    Aún no hay ventas cobradas.
                  </td>
                </tr>
              ) : (
                (data?.topProductos || []).map((p) => (
                  <tr key={p.nombre} className="hover:bg-slate-50">
                    <td className="py-3 px-5 font-medium text-slate-900">{p.nombre}</td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-600">{p.cantidad}</td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums font-medium text-slate-900">
                      {formatMoney(p.total, currency)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
