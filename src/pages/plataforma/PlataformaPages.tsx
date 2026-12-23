import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  LayoutDashboard,
  Building2,
  CreditCard,
  Inbox,
  Layers,
  LogOut,
  FileDown,
  UserCheck,
  Check,
  X,
} from 'lucide-react';
import { apiRequest, downloadFile } from '../../lib/api.ts';
import { useAppStore } from '../../store/useAppStore.ts';
import { formatDateShort, formatMoney } from '../../lib/format.ts';
import type {
  AuthSession,
  Plan,
  SolicitudSuscripcion,
  PagoSuscripcion,
  SuperAuthSession,
  Suscripcion,
} from '../../types/cafeflow.ts';

export function PlataformaLoginPage() {
  const [email, setEmail] = useState('super@cafeflow.com');
  const [password, setPassword] = useState('SuperAdmin123!');
  const [error, setError] = useState('');
  const setSuperSession = useAppStore((s) => s.setSuperSession);
  const navigate = useNavigate();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const data = await apiRequest<SuperAuthSession>('/admin-plataforma/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setSuperSession(data);
      navigate('/admin-plataforma');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Credenciales inválidas');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-8 space-y-5">
        <div>
          <p className="font-display text-lg font-bold text-slate-900">CafeFlow Plataforma</p>
          <p className="text-xs text-slate-500 mt-1">Consola de super administrador SaaS</p>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm" placeholder="super@cafeflow.com" />
          <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm" placeholder="Contraseña" />
          {error && <p className="text-xs text-red-700">{error}</p>}
          <button type="submit" className="w-full rounded-lg bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer">
            Entrar a consola
          </button>
        </form>
        <p className="text-xs text-slate-500 text-center">
          Demo precargada: super@cafeflow.com / SuperAdmin123! ·{' '}
          <Link to="/login" className="underline text-slate-700">Volver al POS</Link>
        </p>
      </div>
    </div>
  );
}

export function PlataformaShell() {
  const superSession = useAppStore((s) => s.superSession);
  const superLogout = useAppStore((s) => s.superLogout);
  const navigate = useNavigate();

  if (!superSession) return null;

  const nav = [
    { to: '/admin-plataforma', label: 'MRR y resumen', icon: LayoutDashboard, end: true },
    { to: '/admin-plataforma/negocios', label: 'Negocios', icon: Building2 },
    { to: '/admin-plataforma/solicitudes', label: 'Solicitudes', icon: Inbox },
    { to: '/admin-plataforma/planes', label: 'Planes', icon: Layers },
    { to: '/admin-plataforma/pagos', label: 'Pagos y facturas', icon: CreditCard },
  ];

  return (
    <div className="min-h-screen flex bg-slate-50">
      <aside className="hidden md:flex md:w-60 md:flex-col md:fixed md:inset-y-0 bg-slate-900 text-slate-200">
        <div className="h-16 px-5 flex items-center border-b border-slate-800 font-display font-bold text-white">
          CafeFlow Admin
        </div>
        <nav className="flex-1 p-3 space-y-1">
          {nav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium ${
                    isActive ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white hover:bg-white/5'
                  }`
                }
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </NavLink>
            );
          })}
        </nav>
        <div className="p-4 border-t border-slate-800 space-y-2">
          <p className="text-xs text-slate-400 truncate">{superSession.admin.email}</p>
          <button
            onClick={() => { superLogout(); navigate('/admin-plataforma/login'); }}
            className="w-full flex items-center justify-center gap-2 rounded-lg border border-slate-700 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Salir
          </button>
        </div>
      </aside>
      <div className="flex-1 md:pl-60 min-w-0">
        <header className="md:hidden h-14 bg-slate-900 text-white px-4 flex items-center justify-between">
          <span className="font-display font-bold">CafeFlow Admin</span>
          <Link to="/admin-plataforma/negocios" className="text-xs underline">Negocios</Link>
        </header>
        <main className="p-5 lg:p-8 max-w-6xl">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export function PlataformaDashboardPage() {
  const [data, setData] = useState<{
    mrr: number;
    negociosTotales: number;
    negociosActivos: number;
    porVencer: number;
    solicitudesPendientes: number;
    ingresosMes: number;
    vencimientos: { negocioId: string; negocioNombre: string; planNombre: string; diasRestantes: number; esTrial: boolean }[];
    serieMensual: { mes: string; ingresos: number }[];
  } | null>(null);

  useEffect(() => {
    apiRequest('/admin-plataforma/reportes/mrr', { superAuth: true })
      .then((d) => setData(d as typeof data))
      .catch(() => undefined);
  }, []);

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-bold text-slate-900">Panel de ingresos SaaS</h1>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">MRR recurrente</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">{formatMoney(data?.mrr ?? 0, 'USD')}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Negocios activos</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {data?.negociosActivos ?? 0} <span className="text-sm font-normal text-slate-400">/ {data?.negociosTotales ?? 0}</span>
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Por vencer (14d)</p>
          <p className="mt-2 font-mono text-2xl font-bold text-amber-700 tabular-nums">{data?.porVencer ?? 0}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Solicitudes pendientes</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">{data?.solicitudesPendientes ?? 0}</p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="font-display text-sm font-semibold text-slate-900 mb-4">Evolución de ingresos mensuales</h2>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data?.serieMensual || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="mes" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
              <Tooltip formatter={(v) => formatMoney(Number(v), 'USD')} />
              <Area type="monotone" dataKey="ingresos" stroke="#0f766e" fill="#ccfbf1" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 font-display text-sm font-semibold">Próximos vencimientos</div>
        <div className="divide-y divide-slate-100">
          {(data?.vencimientos || []).map((v) => (
            <div key={v.negocioId} className="px-5 py-3 flex justify-between text-sm">
              <span>{v.negocioNombre} · <span className="text-xs text-slate-500">{v.planNombre}{v.esTrial ? ' (trial)' : ''}</span></span>
              <span className="font-mono text-xs text-amber-800">{v.diasRestantes} días restantes</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function PlataformaNegociosPage() {
  const startImpersonation = useAppStore((s) => s.startImpersonation);
  const navigate = useNavigate();
  const [negocios, setNegocios] = useState<{ id: string; nombre: string; moneda: string; tipoNegocio: string; sucursalesCount: number; usuariosCount: number; suscripcion: Suscripcion | null }[]>([]);
  const [planes, setPlanes] = useState<Plan[]>([]);
  const [nombre, setNombre] = useState('');
  const [adminNombre, setAdminNombre] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [planId, setPlanId] = useState('');
  const [activarDirecto, setActivarDirecto] = useState(true);

  const load = useCallback(async () => {
    const [n, p] = await Promise.all([
      apiRequest<typeof negocios>('/admin-plataforma/negocios', { superAuth: true }),
      apiRequest<Plan[]>('/admin-plataforma/planes', { superAuth: true }),
    ]);
    setNegocios(n);
    setPlanes(p);
    if (!planId && p[1]) setPlanId(p[1].id);
  }, [planId]);

  useEffect(() => { load().catch(() => undefined); }, [load]);

  const crear = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/admin-plataforma/negocios', {
      method: 'POST',
      superAuth: true,
      body: JSON.stringify({ nombre, adminNombre, adminEmail, adminPassword: 'Demo123!', planId, activarDirecto, moneda: 'USD' }),
    });
    setNombre('');
    setAdminNombre('');
    setAdminEmail('');
    load();
  };

  const impersonar = async (id: string) => {
    const auth = await apiRequest<AuthSession>(`/admin-plataforma/negocios/${id}/impersonar`, {
      method: 'POST',
      superAuth: true,
      body: JSON.stringify({ motivo: 'Soporte desde consola' }),
    });
    startImpersonation(auth);
    navigate('/admin');
  };

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-bold text-slate-900">Negocios registrados</h1>

      <form onSubmit={crear} className="bg-white border border-slate-200 rounded-xl p-5 grid sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        <input required value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre negocio" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
        <input required value={adminNombre} onChange={(e) => setAdminNombre(e.target.value)} placeholder="Nombre admin" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
        <input required type="email" value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} placeholder="Email admin" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
        <select value={planId} onChange={(e) => setPlanId(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
          {planes.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </select>
        <button type="submit" className="rounded-lg bg-slate-900 py-2 px-4 text-xs font-semibold text-white cursor-pointer">Crear negocio</button>
        <label className="sm:col-span-5 flex items-center gap-2 text-xs text-slate-600">
          <input type="checkbox" checked={activarDirecto} onChange={(e) => setActivarDirecto(e.target.checked)} />
          Activar directamente sin esperar pago (registro manual)
        </label>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-100 text-left text-xs text-slate-500">
              <th className="py-3 px-5 font-medium">Negocio</th>
              <th className="py-3 px-5 font-medium">Plan</th>
              <th className="py-3 px-5 font-medium">Estado</th>
              <th className="py-3 px-5 font-medium text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {negocios.map((n) => (
              <tr key={n.id}>
                <td className="py-3 px-5">
                  <p className="font-medium text-slate-900">{n.nombre}</p>
                  <p className="text-xs text-slate-500">{n.tipoNegocio} · {n.moneda} · {n.sucursalesCount} suc · {n.usuariosCount} usr</p>
                </td>
                <td className="py-3 px-5 text-xs text-slate-700">{n.suscripcion?.plan?.nombre || '-'}</td>
                <td className="py-3 px-5 text-xs capitalize text-slate-700">{n.suscripcion?.estado?.replace('_', ' ') || '-'}</td>
                <td className="py-3 px-5 text-right">
                  <button
                    onClick={() => impersonar(n.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    Impersonar
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function PlataformaSolicitudesPage() {
  const [list, setList] = useState<SolicitudSuscripcion[]>([]);
  const load = useCallback(() => {
    apiRequest<SolicitudSuscripcion[]>('/admin-plataforma/solicitudes', { superAuth: true }).then(setList).catch(() => undefined);
  }, []);
  useEffect(() => { load(); }, [load]);

  const procesar = async (id: string, accion: 'aprobar' | 'rechazar') => {
    await apiRequest(`/admin-plataforma/solicitudes/${id}/${accion}`, { method: 'POST', superAuth: true });
    load();
  };

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-bold text-slate-900">Solicitudes de pago manual</h1>
      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
        {list.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500">Sin solicitudes.</p>
        ) : (
          list.map((s) => (
            <div key={s.id} className="p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="font-medium text-slate-900">
                  {s.negocioNombre} · Plan {s.planNombre}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {s.metodo} · {formatMoney(s.montoEstimado, s.moneda)} · Estado: {s.estado} · {s.notas}
                </p>
              </div>
              {s.estado === 'pendiente' && (
                <div className="flex gap-2">
                  <button onClick={() => procesar(s.id, 'aprobar')} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer">
                    <Check className="w-3.5 h-3.5" /> Aprobar
                  </button>
                  <button onClick={() => procesar(s.id, 'rechazar')} className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 cursor-pointer">
                    <X className="w-3.5 h-3.5" /> Rechazar
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function PlataformaPlanesPage() {
  const [planes, setPlanes] = useState<Plan[]>([]);
  useEffect(() => {
    apiRequest<Plan[]>('/admin-plataforma/planes', { superAuth: true }).then(setPlanes).catch(() => undefined);
  }, []);

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-bold text-slate-900">Planes y precios por moneda</h1>
      <div className="grid md:grid-cols-2 gap-4">
        {planes.map((p) => (
          <div key={p.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex justify-between">
              <h2 className="font-display font-bold text-slate-900">{p.nombre}</h2>
              <span className="text-xs text-slate-500">{p.tipoPeriodo} · Trial {p.trialDias}d · Gracia {p.graciaDias}d</span>
            </div>
            <p className="text-xs text-slate-600">{p.descripcion}</p>
            <div className="flex flex-wrap gap-3 pt-2 border-t border-slate-100 font-mono text-xs text-slate-800">
              {(p.precios || []).map((pr) => (
                <span key={pr.id}>{pr.moneda}: {pr.monto}</span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PlataformaPagosPage() {
  const [pagos, setPagos] = useState<PagoSuscripcion[]>([]);
  useEffect(() => {
    apiRequest<PagoSuscripcion[]>('/admin-plataforma/pagos', { superAuth: true }).then(setPagos).catch(() => undefined);
  }, []);

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-bold text-slate-900">Pagos globales y facturas</h1>
      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-100 text-left text-xs text-slate-500">
              <th className="py-3 px-5 font-medium">Factura</th>
              <th className="py-3 px-5 font-medium">Negocio</th>
              <th className="py-3 px-5 font-medium">Método</th>
              <th className="py-3 px-5 font-medium text-right">Monto</th>
              <th className="py-3 px-5 font-medium text-right">PDF</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {pagos.map((p) => (
              <tr key={p.id}>
                <td className="py-3 px-5 font-mono text-xs text-slate-600">{p.numeroFactura || 'Sin numerar'} · {formatDateShort(p.createdAt)}</td>
                <td className="py-3 px-5 font-medium text-slate-900">{p.negocioNombre} <span className="text-xs text-slate-500 font-normal">({p.planNombre})</span></td>
                <td className="py-3 px-5 text-xs uppercase text-slate-600">{p.metodo}</td>
                <td className="py-3 px-5 text-right font-mono tabular-nums">{formatMoney(p.monto, p.moneda)}</td>
                <td className="py-3 px-5 text-right">
                  <button
                    onClick={() => downloadFile(`/admin-plataforma/pagos/${p.id}/invoice.pdf`, `factura-${p.numeroFactura || p.id}.pdf`, true)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs cursor-pointer"
                  >
                    <FileDown className="w-3.5 h-3.5" /> PDF
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
