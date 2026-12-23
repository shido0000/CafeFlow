import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  UtensilsCrossed,
  CreditCard,
  ChefHat,
  Package,
  Store,
  Settings,
  LogOut,
  Menu,
  X,
  QrCode,
  Layers,
  Users,
  Printer,
  BarChart3,
  Receipt,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore.ts';
import { ROL_LABEL } from '../lib/format.ts';
import {
  SuscripcionBanner,
  SyncIndicator,
  ImpersonationBar,
  OfflineBanner,
  PWAInstallButton,
  PrintPreviewModal,
} from './TransversalUI.tsx';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: string[];
  end?: boolean;
}

const OPERACION_NAV: NavItem[] = [
  { to: '/mesero', label: 'Mesas', icon: UtensilsCrossed, roles: ['admin', 'gerente', 'mesero'] },
  { to: '/cajero', label: 'Caja y cobros', icon: CreditCard, roles: ['admin', 'gerente', 'cajero'] },
  { to: '/cocina', label: 'Cocina', icon: ChefHat, roles: ['admin', 'gerente', 'cocina'] },
  { to: '/cajero/caja/cerrar', label: 'Turno de caja', icon: Wallet, roles: ['admin', 'gerente', 'cajero'] },
];

const ADMIN_NAV: NavItem[] = [
  { to: '/admin', label: 'Resumen', icon: LayoutDashboard, roles: ['admin', 'gerente'], end: true },
  { to: '/admin/productos', label: 'Productos', icon: Layers, roles: ['admin', 'gerente'] },
  { to: '/admin/mesas', label: 'Mesas y QR', icon: QrCode, roles: ['admin', 'gerente'] },
  { to: '/admin/inventario', label: 'Inventario', icon: Package, roles: ['admin', 'gerente'] },
  { to: '/admin/usuarios', label: 'Usuarios', icon: Users, roles: ['admin', 'gerente'] },
  { to: '/admin/sucursales', label: 'Sucursales', icon: Store, roles: ['admin', 'gerente'] },
  { to: '/admin/impresoras', label: 'Impresoras', icon: Printer, roles: ['admin', 'gerente'] },
  { to: '/admin/reportes', label: 'Reportes', icon: BarChart3, roles: ['admin', 'gerente'] },
  { to: '/admin/negocio', label: 'Configuración', icon: Settings, roles: ['admin', 'gerente'] },
  { to: '/suscripcion', label: 'Suscripción', icon: Receipt, roles: ['admin', 'gerente'] },
];

export function AppShell() {
  const session = useAppStore((s) => s.session);
  const sucursalActivaId = useAppStore((s) => s.sucursalActivaId);
  const setSucursalActiva = useAppStore((s) => s.setSucursalActiva);
  const logout = useAppStore((s) => s.logout);
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);

  if (!session) return null;
  const rol = session.usuario.rol;
  const sub = session.suscripcion;
  const sucursalActual = session.sucursales.find((s) => s.id === sucursalActivaId) || session.sucursales[0];

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const renderLinks = (items: NavItem[]) =>
    items
      .filter((i) => !i.roles || i.roles.includes(rol))
      .map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={() => setDrawerOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-accent-soft text-accent'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`
            }
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span className="truncate">{item.label}</span>
          </NavLink>
        );
      });

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-5 h-16 border-b border-slate-200">
        <Link to="/" className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
          CafeFlow
        </Link>
        <button
          onClick={() => setDrawerOpen(false)}
          className="lg:hidden rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          aria-label="Cerrar menú"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="px-4 py-3 border-b border-slate-100">
        <p className="text-xs font-medium text-slate-900 truncate">{session.negocio.nombre}</p>
        {session.sucursales.length > 1 ? (
          <select
            value={sucursalActivaId || ''}
            onChange={(e) => setSucursalActiva(e.target.value)}
            className="mt-1.5 w-full rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700"
          >
            {session.sucursales.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
          </select>
        ) : (
          <p className="text-xs text-slate-500 truncate">
            {sucursalActual?.nombre || 'Principal'} · {session.negocio.moneda}
          </p>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {sub?.estado !== 'suspendida' && (
          <div>
            <p className="px-3 mb-1.5 text-xs font-medium text-slate-400">Operación</p>
            <div className="space-y-0.5">{renderLinks(OPERACION_NAV)}</div>
          </div>
        )}
        <div>
          <p className="px-3 mb-1.5 text-xs font-medium text-slate-400">Administración</p>
          <div className="space-y-0.5">{renderLinks(ADMIN_NAV)}</div>
        </div>
        <div className="pt-2 border-t border-slate-100">
          <Link
            to="/m/demo-mesa-2"
            onClick={() => setDrawerOpen(false)}
            className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            <span className="truncate">Ver menú QR cliente</span>
          </Link>
        </div>
      </nav>

      <div className="border-t border-slate-200 p-4 space-y-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-900 truncate">{session.usuario.nombre}</p>
          <p className="text-xs text-slate-500 truncate">
            {ROL_LABEL[rol] || rol} · {sub?.plan?.nombre || 'Plan'}
          </p>
        </div>
        <button
          onClick={handleLogout}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Cerrar sesión
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Desktop sidebar */}
      <aside className="no-print hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-white h-full border-r border-slate-200">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex-1 lg:pl-60 flex flex-col min-w-0">
        <ImpersonationBar />
        <SuscripcionBanner />
        <OfflineBanner />

        <header className="no-print sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100 -ml-2"
              aria-label="Abrir menú"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="font-display text-sm font-semibold text-slate-900 truncate">
              {sucursalActual?.nombre || 'Principal'}
            </span>
            <span className="hidden sm:inline text-slate-300" aria-hidden="true">/</span>
            <span className="hidden sm:inline text-xs text-slate-500 truncate">
              {session.negocio.nombre}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <SyncIndicator />
            <PWAInstallButton compact />
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 min-w-0">
          <Outlet />
        </main>
      </div>

      <PrintPreviewModal />
    </div>
  );
}
