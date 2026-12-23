import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { SocketProvider } from './components/SocketProvider.tsx';
import { AppShell } from './components/AppShell.tsx';
import { useAppStore } from './store/useAppStore.ts';

import { LoginPage } from './pages/LoginPage.tsx';
import { RegistroNegocioPage } from './pages/RegistroNegocioPage.tsx';
import { SeleccionarSucursalPage } from './pages/SeleccionarSucursalPage.tsx';
import { QrClientePage } from './pages/qr/QrClientePage.tsx';
import { MeseroPage } from './pages/mesero/MeseroPage.tsx';
import { CajeroPage } from './pages/cajero/CajeroPage.tsx';
import { CocinaPage } from './pages/cocina/CocinaPage.tsx';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage.tsx';
import {
  AdminMesasPage,
  AdminProductosPage,
  AdminInventarioPage,
  AdminUsuariosPage,
  AdminSucursalesPage,
  AdminImpresorasPage,
  AdminNegocioPage,
} from './pages/admin/AdminCrudPages.tsx';
import { SuscripcionPage } from './pages/suscripcion/SuscripcionPages.tsx';
import {
  PlataformaLoginPage,
  PlataformaShell,
  PlataformaDashboardPage,
  PlataformaNegociosPage,
  PlataformaSolicitudesPage,
  PlataformaPlanesPage,
  PlataformaPagosPage,
} from './pages/plataforma/PlataformaPages.tsx';

function RequireBusinessAuth({ children, allowSuspended = false }: { children: React.ReactNode; allowSuspended?: boolean }) {
  const session = useAppStore((s) => s.session);
  if (!session) return <Navigate to="/login" replace />;
  const estado = session.suscripcion?.estado;
  if (!allowSuspended && estado === 'suspendida') {
    return <Navigate to="/suscripcion-requerida" replace />;
  }
  return <>{children}</>;
}

function RequireSuperAuth({ children }: { children: React.ReactNode }) {
  const superSession = useAppStore((s) => s.superSession);
  if (!superSession) return <Navigate to="/admin-plataforma/login" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <BrowserRouter>
      <SocketProvider>
        <Routes>
          {/* Public Auth & Onboarding */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/registro-negocio" element={<RegistroNegocioPage />} />
          <Route
            path="/seleccionar-sucursal"
            element={
              <RequireBusinessAuth allowSuspended>
                <SeleccionarSucursalPage />
              </RequireBusinessAuth>
            }
          />

          {/* Public QR Customer */}
          <Route path="/m/:qrToken" element={<QrClientePage mode="landing" />} />
          <Route path="/m/:qrToken/menu" element={<QrClientePage mode="menu" />} />
          <Route path="/m/:qrToken/pedido/:pedidoId" element={<QrClientePage mode="pedido" />} />

          {/* Blocked screen */}
          <Route path="/suscripcion-requerida" element={<SuscripcionPage mode="bloqueado" />} />

          {/* Protected POS & Business Admin */}
          <Route
            element={
              <RequireBusinessAuth allowSuspended>
                <AppShell />
              </RequireBusinessAuth>
            }
          >
            {/* Mesero */}
            <Route path="/mesero" element={<RequireBusinessAuth><MeseroPage /></RequireBusinessAuth>} />
            <Route path="/mesero/mesa/:mesaId" element={<RequireBusinessAuth><MeseroPage /></RequireBusinessAuth>} />
            <Route path="/mesero/pedido/:pedidoId" element={<RequireBusinessAuth><MeseroPage /></RequireBusinessAuth>} />

            {/* Cajero */}
            <Route path="/cajero" element={<RequireBusinessAuth><CajeroPage mode="panel" /></RequireBusinessAuth>} />
            <Route path="/cajero/cobrar/:pedidoId" element={<RequireBusinessAuth><CajeroPage mode="cobrar" /></RequireBusinessAuth>} />
            <Route path="/cajero/dividir/:pedidoId" element={<RequireBusinessAuth><CajeroPage mode="dividir" /></RequireBusinessAuth>} />
            <Route path="/cajero/caja/abrir" element={<RequireBusinessAuth><CajeroPage mode="caja" /></RequireBusinessAuth>} />
            <Route path="/cajero/caja/cerrar" element={<RequireBusinessAuth><CajeroPage mode="caja" /></RequireBusinessAuth>} />

            {/* Cocina */}
            <Route path="/cocina" element={<RequireBusinessAuth><CocinaPage /></RequireBusinessAuth>} />

            {/* Admin Negocio */}
            <Route path="/admin" element={<RequireBusinessAuth><AdminDashboardPage /></RequireBusinessAuth>} />
            <Route path="/admin/reportes" element={<RequireBusinessAuth><AdminDashboardPage title="Reportes de ventas" /></RequireBusinessAuth>} />
            <Route path="/admin/mesas" element={<RequireBusinessAuth><AdminMesasPage /></RequireBusinessAuth>} />
            <Route path="/admin/productos" element={<RequireBusinessAuth><AdminProductosPage /></RequireBusinessAuth>} />
            <Route path="/admin/inventario" element={<RequireBusinessAuth><AdminInventarioPage /></RequireBusinessAuth>} />
            <Route path="/admin/usuarios" element={<RequireBusinessAuth><AdminUsuariosPage /></RequireBusinessAuth>} />
            <Route path="/admin/sucursales" element={<RequireBusinessAuth><AdminSucursalesPage /></RequireBusinessAuth>} />
            <Route path="/admin/impresoras" element={<RequireBusinessAuth><AdminImpresorasPage /></RequireBusinessAuth>} />
            <Route path="/admin/negocio" element={<RequireBusinessAuth><AdminNegocioPage /></RequireBusinessAuth>} />

            {/* Suscripción (accesible incluso suspendida) */}
            <Route path="/suscripcion" element={<SuscripcionPage mode="actual" />} />
            <Route path="/suscripcion/planes" element={<SuscripcionPage mode="planes" />} />
            <Route path="/suscripcion/pago-manual" element={<SuscripcionPage mode="manual" />} />
            <Route path="/suscripcion/pago-paypal" element={<SuscripcionPage mode="paypal" />} />
            <Route path="/suscripcion/historial" element={<SuscripcionPage mode="historial" />} />
          </Route>

          {/* Super Admin Plataforma */}
          <Route path="/admin-plataforma/login" element={<PlataformaLoginPage />} />
          <Route
            path="/admin-plataforma"
            element={
              <RequireSuperAuth>
                <PlataformaShell />
              </RequireSuperAuth>
            }
          >
            <Route index element={<PlataformaDashboardPage />} />
            <Route path="negocios" element={<PlataformaNegociosPage />} />
            <Route path="solicitudes" element={<PlataformaSolicitudesPage />} />
            <Route path="planes" element={<PlataformaPlanesPage />} />
            <Route path="pagos" element={<PlataformaPagosPage />} />
          </Route>

          {/* Default route */}
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </SocketProvider>
    </BrowserRouter>
  );
}
