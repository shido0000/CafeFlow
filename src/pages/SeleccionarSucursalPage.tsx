import { useNavigate } from 'react-router-dom';
import { Store, ArrowRight } from 'lucide-react';
import { useAppStore } from '../store/useAppStore.ts';

export function SeleccionarSucursalPage() {
  const session = useAppStore((s) => s.session);
  const setSucursalActiva = useAppStore((s) => s.setSucursalActiva);
  const navigate = useNavigate();

  if (!session) return null;

  const choose = (id: string) => {
    setSucursalActiva(id);
    if (session.usuario.rol === 'cajero') navigate('/cajero');
    else if (session.usuario.rol === 'mesero') navigate('/mesero');
    else if (session.usuario.rol === 'cocina') navigate('/cocina');
    else navigate('/admin');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl p-8">
        <h1 className="font-display text-2xl font-bold text-slate-900">Selecciona una sucursal</h1>
        <p className="mt-1 text-sm text-slate-500">
          {session.negocio.nombre} · Elige dónde operarás en esta sesión.
        </p>

        <div className="mt-6 space-y-2.5">
          {session.sucursales.map((suc) => (
            <button
              key={suc.id}
              onClick={() => choose(suc.id)}
              className="w-full flex items-center justify-between gap-4 rounded-xl border border-slate-200 px-4 py-3.5 text-left hover:border-teal-600 hover:bg-teal-50/40 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Store className="w-5 h-5 text-slate-500 shrink-0" />
                <div className="min-w-0">
                  <p className="font-medium text-slate-900 truncate">{suc.nombre}</p>
                  {suc.direccion && <p className="text-xs text-slate-500 truncate">{suc.direccion}</p>}
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
