import { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  Search,
  ShoppingBag,
  Plus,
  Minus,
  X,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Coffee,
  Utensils,
} from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import { formatMoney, ESTADO_PEDIDO_LABEL } from '../../lib/format.ts';
import type {
  Categoria,
  Producto,
  ModificadorSeleccionado,
  Pedido,
} from '../../types/cafeflow.ts';

interface MenuResponse {
  mesa: { id: string; numero: string; zona?: string | null; capacidad: number; qrToken: string };
  sucursal: { id: string; nombre: string; direccion?: string | null };
  negocio: {
    id: string;
    nombre: string;
    tipoNegocio: string;
    moneda: string;
    impuestoPct: number;
    propinaSugeridaPct: number;
    acento: string;
  };
  categorias: Categoria[];
  productos: Producto[];
}

interface CartItem {
  key: string;
  producto: Producto;
  cantidad: number;
  modificadores: ModificadorSeleccionado[];
  notas: string;
  precioUnitario: number;
}

export function QrClientePage({ mode = 'landing' }: { mode?: 'landing' | 'menu' | 'pedido' }) {
  const { qrToken = 'demo-mesa-2', pedidoId } = useParams();
  const navigate = useNavigate();

  const [menu, setMenu] = useState<MenuResponse | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [catFilter, setCatFilter] = useState('todas');
  const [search, setSearch] = useState('');

  const [selectedProd, setSelectedProd] = useState<Producto | null>(null);
  const [modSel, setModSel] = useState<Record<string, ModificadorSeleccionado[]>>({});
  const [qty, setQty] = useState(1);
  const [notas, setNotas] = useState('');

  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [pedidoEstado, setPedidoEstado] = useState<Pedido | null>(null);

  useEffect(() => {
    setLoading(true);
    apiRequest<MenuResponse>(`/public/menu/${qrToken}`, { skipSucursal: true })
      .then((data) => {
        setMenu(data);
        setError('');
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Mesa no disponible'))
      .finally(() => setLoading(false));
  }, [qrToken]);

  useEffect(() => {
    if (mode !== 'pedido' || !pedidoId) return;
    const load = () => {
      apiRequest<Pedido>(`/public/pedidos/${pedidoId}`, { skipSucursal: true })
        .then(setPedidoEstado)
        .catch(() => undefined);
    };
    load();
    const t = window.setInterval(load, 5000);
    return () => window.clearInterval(t);
  }, [mode, pedidoId]);

  const openProducto = (prod: Producto) => {
    setSelectedProd(prod);
    setQty(1);
    setNotas('');
    const init: Record<string, ModificadorSeleccionado[]> = {};
    for (const m of prod.modificadores || []) {
      if (m.requerido && m.opciones.length > 0) {
        init[m.id] = [
          {
            modificadorId: m.id,
            modificadorNombre: m.nombre,
            opcionNombre: m.opciones[0].nombre,
            precioExtra: Number(m.opciones[0].precio_extra || 0),
          },
        ];
      }
    }
    setModSel(init);
  };

  const toggleMod = (modId: string, modNombre: string, tipo: 'single' | 'multi', optNombre: string, extra: number) => {
    setModSel((prev) => {
      const current = prev[modId] || [];
      if (tipo === 'single') {
        return {
          ...prev,
          [modId]: [{ modificadorId: modId, modificadorNombre: modNombre, opcionNombre: optNombre, precioExtra: extra }],
        };
      }
      const exists = current.some((c) => c.opcionNombre === optNombre);
      return {
        ...prev,
        [modId]: exists
          ? current.filter((c) => c.opcionNombre !== optNombre)
          : [...current, { modificadorId: modId, modificadorNombre: modNombre, opcionNombre: optNombre, precioExtra: extra }],
      };
    });
  };

  const addToCart = () => {
    if (!selectedProd) return;
    const mods = Object.values(modSel).flat();
    const extraSum = mods.reduce((s, m) => s + m.precioExtra, 0);
    const precioUnitario = Number(selectedProd.precio) + extraSum;
    setCart((prev) => [
      ...prev,
      {
        key: `${selectedProd.id}-${Date.now()}`,
        producto: selectedProd,
        cantidad: qty,
        modificadores: mods,
        notas,
        precioUnitario,
      },
    ]);
    setSelectedProd(null);
  };

  const subtotal = cart.reduce((s, i) => s + i.precioUnitario * i.cantidad, 0);
  const currency = menu?.negocio.moneda || 'USD';
  const impuesto = subtotal * ((menu?.negocio.impuestoPct || 0) / 100);
  const total = subtotal + impuesto;
  const totalItems = cart.reduce((s, i) => s + i.cantidad, 0);

  const enviarPedido = async () => {
    if (cart.length === 0 || !menu) return;
    setSubmitting(true);
    try {
      const res = await apiRequest<{ pedido: Pedido }>('/public/pedidos', {
        method: 'POST',
        skipSucursal: true,
        body: JSON.stringify({
          qrToken,
          items: cart.map((c) => ({
            productoId: c.producto.id,
            cantidad: c.cantidad,
            modificadores: c.modificadores,
            notas: c.notas || undefined,
          })),
        }),
      });
      setCart([]);
      setCartOpen(false);
      navigate(`/m/${qrToken}/pedido/${res.pedido.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al enviar el pedido');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <p className="text-sm text-slate-500">Cargando menú de la mesa…</p>
      </div>
    );
  }

  if (error || !menu) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-sm text-center bg-white border border-slate-200 rounded-2xl p-8">
          <Coffee className="w-8 h-8 text-slate-400 mx-auto" />
          <h1 className="mt-3 font-display text-lg font-bold text-slate-900">Código QR no válido</h1>
          <p className="mt-1 text-sm text-slate-500">{error || 'Solicita asistencia al personal.'}</p>
          <Link to="/login" className="mt-5 inline-block text-xs font-medium text-teal-700 underline">
            Ir al inicio de sesión
          </Link>
        </div>
      </div>
    );
  }

  // Order status screen
  if (mode === 'pedido') {
    const stepOrder = ['enviado', 'preparando', 'listo', 'por_cobrar', 'pagado'];
    const curIdx = stepOrder.indexOf(pedidoEstado?.estado || 'enviado');

    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-4 h-14 flex items-center justify-between">
          <span className="font-display font-bold text-slate-900">{menu.negocio.nombre}</span>
          <span className="text-xs text-slate-500">Mesa {menu.mesa.numero}</span>
        </header>

        <main className="max-w-md w-full mx-auto p-5 flex-1 space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center">
            <CheckCircle2 className="w-10 h-10 text-teal-700 mx-auto" />
            <h1 className="mt-3 font-display text-xl font-bold text-slate-900">
              Pedido enviado a cocina
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Orden #{pedidoEstado?.codigoCorto || pedidoId?.slice(-6).toUpperCase()} · Estado actual:{' '}
              <strong className="text-slate-900">
                {ESTADO_PEDIDO_LABEL[pedidoEstado?.estado || 'enviado']}
              </strong>
            </p>
            <p className="mt-2 text-xs text-slate-500">
              El pago se realiza de forma presencial en caja al finalizar tu visita.
            </p>

            <div className="mt-6 space-y-2 text-left">
              {[
                { key: 'enviado', label: 'Recibido en cocina y barra' },
                { key: 'preparando', label: 'En preparación' },
                { key: 'listo', label: 'Listo para entregar' },
                { key: 'por_cobrar', label: 'Disponible para cobro en caja' },
              ].map((st, idx) => {
                const done = curIdx >= idx;
                return (
                  <div
                    key={st.key}
                    className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${
                      done ? 'bg-teal-50 text-teal-900' : 'text-slate-400'
                    }`}
                  >
                    <Clock className="w-4 h-4 shrink-0" />
                    <span className={done ? 'font-medium' : ''}>{st.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {pedidoEstado?.items && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900">Resumen de tu orden</h2>
              <div className="divide-y divide-slate-100">
                {pedidoEstado.items.map((it) => (
                  <div key={it.id} className="py-2 flex justify-between gap-2 text-sm">
                    <span className="text-slate-700">
                      {it.cantidad}x {it.nombreSnapshot}
                    </span>
                    <span className="font-mono tabular-nums text-slate-900">
                      {formatMoney(it.precioSnapshot * it.cantidad, currency)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="pt-2 border-t border-slate-200 flex justify-between font-semibold text-slate-900">
                <span>Total estimado</span>
                <span className="font-mono tabular-nums">{formatMoney(pedidoEstado.total, currency)}</span>
              </div>
            </div>
          )}

          <button
            onClick={() => navigate(`/m/${qrToken}/menu`)}
            className="btn-accent w-full rounded-xl py-3 text-sm font-semibold cursor-pointer"
          >
            Hacer un nuevo pedido
          </button>
        </main>
      </div>
    );
  }

  // Landing view
  if (mode === 'landing') {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <div className="relative h-64 bg-slate-900 overflow-hidden">
          <img
            src="/src/assets/images/cafe_cappuccino_latte_1797985526585.jpg"
            alt={menu.negocio.nombre}
            className="w-full h-full object-cover opacity-70"
            referrerPolicy="no-referrer"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-900/30 to-transparent" />
          <div className="absolute bottom-6 left-5 right-5 text-white">
            <p className="text-xs text-teal-200 font-medium">
              {menu.sucursal.nombre} · Mesa {menu.mesa.numero}
              {menu.mesa.zona ? ` (${menu.mesa.zona})` : ''}
            </p>
            <h1 className="mt-1 font-display text-3xl font-bold tracking-tight">{menu.negocio.nombre}</h1>
          </div>
        </div>

        <main className="max-w-md w-full mx-auto p-5 flex-1 flex flex-col justify-between">
          <div className="space-y-4">
            <p className="text-sm text-slate-600 leading-relaxed">
              Explora nuestra carta, personaliza tus bebidas y envía tu pedido directo a cocina sin esperar. Cada orden desde QR genera un ticket independiente y se paga en caja.
            </p>
            <div className="border-t border-slate-200 pt-4 text-xs text-slate-500 flex flex-wrap gap-3">
              <span>{menu.productos.length} productos disponibles</span>
              <span aria-hidden="true">·</span>
              <span>Capacidad mesa: {menu.mesa.capacidad} personas</span>
            </div>
          </div>

          <div className="space-y-3 pt-8">
            <button
              onClick={() => navigate(`/m/${qrToken}/menu`)}
              className="btn-accent w-full rounded-xl py-3.5 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Utensils className="w-4 h-4" />
              Ver menú y ordenar
            </button>
            <Link
              to="/login"
              className="block text-center text-xs text-slate-500 hover:text-slate-800 py-2"
            >
              Acceso para personal del negocio
            </Link>
          </div>
        </main>
      </div>
    );
  }

  // Menu view
  const filteredProds = menu.productos.filter((p) => {
    const matchCat = catFilter === 'todas' || p.categoriaId === catFilter;
    const matchQ =
      !search.trim() ||
      p.nombre.toLowerCase().includes(search.toLowerCase()) ||
      (p.descripcion || '').toLowerCase().includes(search.toLowerCase());
    return matchCat && matchQ;
  });

  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 h-14 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Link to={`/m/${qrToken}`} className="p-1.5 -ml-1.5 text-slate-600 hover:bg-slate-100 rounded-lg">
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="min-w-0">
            <p className="font-display text-sm font-bold text-slate-900 truncate">{menu.negocio.nombre}</p>
            <p className="text-[11px] text-slate-500 truncate">Mesa {menu.mesa.numero} · {menu.sucursal.nombre}</p>
          </div>
        </div>
        <button
          onClick={() => setCartOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 cursor-pointer shrink-0"
        >
          <ShoppingBag className="w-3.5 h-3.5" />
          <span className="tabular-nums">{totalItems}</span>
        </button>
      </header>

      <main className="max-w-3xl mx-auto p-4 space-y-4">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar café, bebidas, postres…"
            className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-4 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            onClick={() => setCatFilter('todas')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
              catFilter === 'todas' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'
            }`}
          >
            Todas
          </button>
          {menu.categorias.map((c) => (
            <button
              key={c.id}
              onClick={() => setCatFilter(c.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                catFilter === c.id ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              {c.nombre}
            </button>
          ))}
        </div>

        <div className="grid sm:grid-cols-2 gap-3.5">
          {filteredProds.map((prod) => (
            <button
              key={prod.id}
              onClick={() => openProducto(prod)}
              className="text-left flex gap-3.5 bg-white border border-slate-200 rounded-xl p-3 hover:border-slate-300 transition-colors cursor-pointer"
            >
              <div className="w-24 h-24 rounded-lg bg-slate-100 overflow-hidden shrink-0 flex items-center justify-center">
                {prod.imagenUrl ? (
                  <img
                    src={prod.imagenUrl}
                    alt={prod.nombre}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <Coffee className="w-7 h-7 text-slate-300" />
                )}
              </div>
              <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
                <div>
                  <h3 className="font-medium text-sm text-slate-900 truncate">{prod.nombre}</h3>
                  {prod.descripcion && (
                    <p className="mt-0.5 text-xs text-slate-500 line-clamp-2">{prod.descripcion}</p>
                  )}
                </div>
                <div className="flex items-center justify-between pt-2">
                  <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                    {formatMoney(prod.precio, currency)}
                  </span>
                  <span className="text-xs font-medium text-accent">Agregar</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      </main>

      {/* Bottom Cart Trigger */}
      {cart.length > 0 && (
        <div className="fixed bottom-4 inset-x-4 max-w-3xl mx-auto z-20">
          <button
            onClick={() => setCartOpen(true)}
            className="btn-accent w-full rounded-xl px-5 py-3.5 text-sm font-semibold flex items-center justify-between shadow-lg cursor-pointer"
          >
            <span>Ver carrito ({totalItems})</span>
            <span className="font-mono tabular-nums">{formatMoney(total, currency)}</span>
          </button>
        </div>
      )}

      {/* Product Modifier Modal */}
      {selectedProd && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 p-0 sm:p-4">
          <div className="w-full max-w-md max-h-[90vh] flex flex-col bg-white rounded-t-2xl sm:rounded-2xl overflow-hidden border border-slate-200">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
              <h3 className="font-display font-semibold text-slate-900">{selectedProd.nombre}</h3>
              <button onClick={() => setSelectedProd(null)} className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto p-5 space-y-5">
              {selectedProd.imagenUrl && (
                <img
                  src={selectedProd.imagenUrl}
                  alt={selectedProd.nombre}
                  className="w-full h-44 object-cover rounded-xl bg-slate-100"
                  referrerPolicy="no-referrer"
                />
              )}
              <p className="text-sm text-slate-600">{selectedProd.descripcion}</p>

              {(selectedProd.modificadores || []).map((mod) => (
                <div key={mod.id} className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900">{mod.nombre}</span>
                    <span className="text-slate-500">
                      {mod.requerido ? 'Obligatorio' : 'Opcional'} · {mod.tipo === 'single' ? 'Elige 1' : 'Varios'}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {mod.opciones.map((opt) => {
                      const active = (modSel[mod.id] || []).some((m) => m.opcionNombre === opt.nombre);
                      return (
                        <button
                          key={opt.nombre}
                          type="button"
                          onClick={() => toggleMod(mod.id, mod.nombre, mod.tipo, opt.nombre, Number(opt.precio_extra || 0))}
                          className={`w-full flex items-center justify-between rounded-lg border px-3.5 py-2.5 text-sm cursor-pointer ${
                            active ? 'border-teal-700 bg-teal-50/60 text-slate-900 font-medium' : 'border-slate-200 text-slate-700'
                          }`}
                        >
                          <span>{opt.nombre}</span>
                          <span className="font-mono text-xs tabular-nums text-slate-500">
                            {opt.precio_extra > 0 ? `+${formatMoney(opt.precio_extra, currency)}` : 'Incluido'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              <div>
                <label className="block text-xs font-semibold text-slate-900 mb-1.5">Notas para cocina / barra</label>
                <input
                  value={notas}
                  onChange={(e) => setNotas(e.target.value)}
                  placeholder="Ej. poco hielo, extra caliente…"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-center gap-4 pt-1">
                <button
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="w-10 h-10 rounded-lg border border-slate-200 flex items-center justify-center cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="font-mono text-lg font-semibold w-8 text-center tabular-nums">{qty}</span>
                <button
                  onClick={() => setQty((q) => q + 1)}
                  className="w-10 h-10 rounded-lg border border-slate-200 flex items-center justify-center cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 border-t border-slate-200 bg-white">
              <button
                onClick={addToCart}
                className="btn-accent w-full rounded-xl py-3 text-sm font-semibold cursor-pointer"
              >
                Agregar al carrito
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cart Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 p-0 sm:p-4">
          <div className="w-full max-w-md max-h-[85vh] flex flex-col bg-white rounded-t-2xl sm:rounded-2xl overflow-hidden border border-slate-200">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
              <h3 className="font-display font-semibold text-slate-900">Tu pedido · Mesa {menu.mesa.numero}</h3>
              <button onClick={() => setCartOpen(false)} className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto p-5 divide-y divide-slate-100">
              {cart.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">Tu carrito está vacío.</p>
              ) : (
                cart.map((c) => (
                  <div key={c.key} className="py-3 flex justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900">
                        {c.cantidad}x {c.producto.nombre}
                      </p>
                      {c.modificadores.length > 0 && (
                        <p className="text-xs text-slate-500">
                          {c.modificadores.map((m) => m.opcionNombre).join(', ')}
                        </p>
                      )}
                      {c.notas && <p className="text-xs italic text-slate-500">{c.notas}</p>}
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className="font-mono text-sm tabular-nums text-slate-900">
                        {formatMoney(c.precioUnitario * c.cantidad, currency)}
                      </span>
                      <button
                        onClick={() => setCart((prev) => prev.filter((x) => x.key !== c.key))}
                        className="text-xs text-red-600 hover:underline cursor-pointer"
                      >
                        Quitar
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
            {cart.length > 0 && (
              <div className="p-5 border-t border-slate-200 space-y-3 bg-slate-50">
                <div className="space-y-1 text-xs text-slate-600">
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums">{formatMoney(subtotal, currency)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Impuesto ({menu.negocio.impuestoPct}%)</span>
                    <span className="font-mono tabular-nums">{formatMoney(impuesto, currency)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-sm text-slate-900 pt-1">
                    <span>Total a pagar en caja</span>
                    <span className="font-mono tabular-nums">{formatMoney(total, currency)}</span>
                  </div>
                </div>
                <button
                  disabled={submitting}
                  onClick={enviarPedido}
                  className="btn-accent w-full rounded-xl py-3 text-sm font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Enviando pedido…' : 'Enviar pedido a cocina'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
