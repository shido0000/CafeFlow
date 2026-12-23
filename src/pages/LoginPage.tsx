import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Coffee, QrCode, ShieldCheck, ArrowRight } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { useAppStore } from '../store/useAppStore.ts';
import type { AuthSession } from '../types/cafeflow.ts';
import { PWAInstallButton } from '../components/TransversalUI.tsx';

function homeByRole(rol: string) {
  switch (rol) {
    case 'cajero':
      return '/cajero';
    case 'mesero':
      return '/mesero';
    case 'cocina':
      return '/cocina';
    default:
      return '/admin';
  }
}

export function LoginPage() {
  const [email, setEmail] = useState('demo@cafeteria.com');
  const [password, setPassword] = useState('Demo123!');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const setSession = useAppStore((s) => s.setSession);
  const navigate = useNavigate();

  const doLogin = async (loginEmail: string, loginPassword: string) => {
    setError('');
    setLoading(true);
    try {
      const data = await apiRequest<AuthSession>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      setSession(data);
      if (data.suscripcion?.estado === 'suspendida') {
        navigate('/suscripcion-requerida');
      } else if (data.suscripcion?.estado === 'pendiente_pago') {
        navigate('/suscripcion/pago-manual');
      } else if (data.sucursales.length > 1) {
        navigate('/seleccionar-sucursal');
      } else {
        navigate(homeByRole(data.usuario.rol));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al iniciar sesión');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    doLogin(email, password);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-8">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          CafeFlow
        </span>
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <Link to="/m/demo-mesa-2" className="hover:text-slate-900 whitespace-nowrap shrink-0">
            Menú QR
          </Link>
          <Link to="/registro-negocio" className="hover:text-slate-900 whitespace-nowrap shrink-0">
            Planes
          </Link>
          <Link to="/admin-plataforma/login" className="hover:text-slate-900 whitespace-nowrap shrink-0">
            Plataforma
          </Link>
        </nav>
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton />
          <Link
            to="/registro-negocio"
            className="btn-accent rounded-lg px-4 py-2 text-xs font-medium whitespace-nowrap shrink-0"
          >
            Crear cuenta
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 lg:p-8">
        <div className="w-full max-w-5xl grid lg:grid-cols-12 gap-0 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          {/* Editorial visual side */}
          <div className="lg:col-span-6 relative min-h-[260px] lg:min-h-[560px] flex flex-col justify-between p-8 bg-slate-900 text-white overflow-hidden">
            <img
              src="/src/assets/images/cafe_cappuccino_latte_1797985526585.jpg"
              alt="Cappuccino artesanal servido en barra"
              className="absolute inset-0 w-full h-full object-cover opacity-55"
              referrerPolicy="no-referrer"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-900/45 to-slate-900/30" />

            <div className="relative z-10 flex items-center gap-2 text-teal-200 text-xs font-medium">
              <Coffee className="w-4 h-4" />
              <span>POS gastronómico multi-sucursal</span>
            </div>

            <div className="relative z-10 space-y-4">
              <h1 className="font-display text-3xl lg:text-4xl font-bold tracking-tight text-balance leading-tight">
                Del pedido en mesa al cierre de caja sin perder una orden.
              </h1>
              <p className="text-sm text-slate-200 max-w-md leading-relaxed">
                Opera con menú QR, cocina en tiempo real, división de cuenta, control de inventario al pagar y sincronización offline para Android.
              </p>
              <div className="flex flex-wrap gap-3 pt-2 text-xs text-slate-200">
                <span>Offline-first</span>
                <span aria-hidden="true">·</span>
                <span>Comandas por estación</span>
                <span aria-hidden="true">·</span>
                <span>Multi-moneda</span>
              </div>
            </div>
          </div>

          {/* Login form side */}
          <div className="lg:col-span-6 p-8 lg:p-10 flex flex-col justify-center">
            <div className="space-y-1.5">
              <h2 className="font-display text-2xl font-bold text-slate-900">Iniciar sesión</h2>
              <p className="text-sm text-slate-500">Accede al panel de tu cafetería, restaurante o bar.</p>
            </div>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Correo electrónico
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                  placeholder="tu@negocio.com"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Contraseña
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                  placeholder="••••••••"
                />
              </div>

              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="btn-accent w-full rounded-lg py-2.5 text-sm font-semibold disabled:opacity-60 cursor-pointer flex items-center justify-center gap-2"
              >
                {loading ? 'Ingresando…' : 'Entrar al sistema'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <div className="mt-7 pt-6 border-t border-slate-200">
              <p className="text-xs font-medium text-slate-500 mb-3">
                Acceso rápido a Cafetería Demo (contraseña: Demo123!)
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => doLogin('demo@cafeteria.com', 'Demo123!')}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 text-left cursor-pointer"
                >
                  Admin · Ana
                </button>
                <button
                  type="button"
                  onClick={() => doLogin('cajero@cafeteria.com', 'Demo123!')}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 text-left cursor-pointer"
                >
                  Cajero · Carlos
                </button>
                <button
                  type="button"
                  onClick={() => doLogin('mesero@cafeteria.com', 'Demo123!')}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 text-left cursor-pointer"
                >
                  Mesero · Lucía
                </button>
                <button
                  type="button"
                  onClick={() => doLogin('cocina@cafeteria.com', 'Demo123!')}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 text-left cursor-pointer"
                >
                  Cocina · Mateo
                </button>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <Link to="/m/demo-mesa-2" className="inline-flex items-center gap-1.5 hover:text-slate-900">
                  <QrCode className="w-3.5 h-3.5" />
                  <span>Probar menú QR (Mesa 2)</span>
                </Link>
                <Link
                  to="/admin-plataforma/login"
                  className="inline-flex items-center gap-1.5 hover:text-slate-900"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Super admin</span>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
