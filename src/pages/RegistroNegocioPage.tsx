import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, ArrowLeft } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { useAppStore } from '../store/useAppStore.ts';
import { formatMoney } from '../lib/format.ts';
import type { AuthSession, Plan } from '../types/cafeflow.ts';

export function RegistroNegocioPage() {
  const [planes, setPlanes] = useState<Plan[]>([]);
  const [moneda, setMoneda] = useState<'USD' | 'EUR' | 'MXN' | 'CUP'>('USD');
  const [planId, setPlanId] = useState('');
  const [negocioNombre, setNegocioNombre] = useState('');
  const [tipoNegocio, setTipoNegocio] = useState<'cafeteria' | 'restaurante' | 'bar' | 'foodcourt' | 'otro'>('cafeteria');
  const [adminNombre, setAdminNombre] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [iniciarTrial, setIniciarTrial] = useState(true);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const setSession = useAppStore((s) => s.setSession);
  const navigate = useNavigate();

  useEffect(() => {
    apiRequest<Plan[]>('/public/planes')
      .then((list) => {
        setPlanes(list);
        const pro = list.find((p) => p.codigo === 'profesional') || list[0];
        if (pro) setPlanId(pro.id);
      })
      .catch(() => undefined);
  }, []);

  const selectedPlan = planes.find((p) => p.id === planId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiRequest<AuthSession>('/onboarding/registro', {
        method: 'POST',
        body: JSON.stringify({
          negocioNombre,
          tipoNegocio,
          moneda,
          adminNombre,
          adminEmail,
          adminPassword,
          planId,
          iniciarTrial: Boolean(iniciarTrial && (selectedPlan?.trialDias || 0) > 0),
        }),
      });
      setSession(data);
      if (data.suscripcion?.estado === 'pendiente_pago') {
        navigate('/suscripcion/pago-manual');
      } else {
        navigate('/admin');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear la cuenta.');
    } finally {
      setLoading(false);
    }
  };

  const getPrecio = (plan: Plan) =>
    plan.precios?.find((p) => p.moneda === moneda)?.monto ?? plan.precioBase;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between">
        <Link to="/login" className="font-display text-lg font-bold text-slate-900">
          CafeFlow
        </Link>
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" />
          Volver al inicio de sesión
        </Link>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-8 lg:py-12">
        <div className="mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl lg:text-3xl font-bold text-slate-900">
              Registra tu negocio en CafeFlow
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Configura tu sucursal principal y empieza con prueba gratuita de 14 días en planes compatibles.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
            {(['USD', 'EUR', 'MXN', 'CUP'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMoneda(m)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  moneda === m ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-8">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {planes.map((plan) => {
              const active = plan.id === planId;
              return (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => {
                    setPlanId(plan.id);
                    if (plan.trialDias <= 0) setIniciarTrial(false);
                    else setIniciarTrial(true);
                  }}
                  className={`text-left rounded-xl border p-5 bg-white transition-colors cursor-pointer ${
                    active ? 'border-teal-700 ring-1 ring-teal-700' : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display font-semibold text-slate-900">{plan.nombre}</span>
                    {active && <Check className="w-4 h-4 text-teal-700" />}
                  </div>
                  <p className="mt-3 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                    {formatMoney(getPrecio(plan), moneda)}
                  </p>
                  <p className="text-xs text-slate-500">
                    {plan.tipoPeriodo === 'unico' ? 'Pago único' : `Por ${plan.tipoPeriodo}`}
                    {plan.trialDias > 0 ? ` · ${plan.trialDias}d prueba` : ''}
                  </p>
                  <p className="mt-3 text-xs text-slate-600 leading-relaxed">{plan.descripcion}</p>
                </button>
              );
            })}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 lg:p-8 grid md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Nombre del negocio</label>
              <input
                required
                value={negocioNombre}
                onChange={(e) => setNegocioNombre(e.target.value)}
                placeholder="Ej. Café del Parque"
                className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Tipo de negocio</label>
              <select
                value={tipoNegocio}
                onChange={(e) => setTipoNegocio(e.target.value as typeof tipoNegocio)}
                className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm bg-white focus:border-teal-600 focus:outline-none"
              >
                <option value="cafeteria">Cafetería</option>
                <option value="restaurante">Restaurante pequeño</option>
                <option value="bar">Bar</option>
                <option value="foodcourt">Food court</option>
                <option value="otro">Otro</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Nombre del administrador</label>
              <input
                required
                value={adminNombre}
                onChange={(e) => setAdminNombre(e.target.value)}
                placeholder="Tu nombre completo"
                className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Correo electrónico</label>
              <input
                required
                type="email"
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                placeholder="admin@tunegocio.com"
                className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Contraseña (mín. 6 caracteres)</label>
              <input
                required
                minLength={6}
                type="password"
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>

            {selectedPlan && selectedPlan.trialDias > 0 && (
              <div className="flex items-center">
                <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={iniciarTrial}
                    onChange={(e) => setIniciarTrial(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  Iniciar con {selectedPlan.trialDias} días de prueba gratuita
                </label>
              </div>
            )}

            {error && (
              <div className="md:col-span-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                {error}
              </div>
            )}

            <div className="md:col-span-2 flex justify-end pt-2">
              <button
                type="submit"
                disabled={loading || !planId}
                className="btn-accent rounded-lg px-6 py-2.5 text-sm font-semibold disabled:opacity-60 cursor-pointer"
              >
                {loading
                  ? 'Creando negocio…'
                  : iniciarTrial && (selectedPlan?.trialDias || 0) > 0
                  ? 'Crear cuenta y empezar prueba'
                  : 'Crear cuenta y continuar al pago'}
              </button>
            </div>
          </div>
        </form>
      </main>
    </div>
  );
}
