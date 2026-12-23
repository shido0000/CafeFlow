import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { Download, Plus, Trash2, AlertTriangle, ExternalLink } from 'lucide-react';
import { apiRequest, downloadFile } from '../../lib/api.ts';
import { useAppStore } from '../../store/useAppStore.ts';
import { ACCENT_PRESETS, formatDateTime, formatMoney, ROL_LABEL } from '../../lib/format.ts';
import type {
  Mesa,
  Categoria,
  Producto,
  InventarioMovimiento,
  Usuario,
  Sucursal,
  Impresora,
  Negocio,
} from '../../types/cafeflow.ts';

// ===== MESAS & QR =====
export function AdminMesasPage() {
  const [mesas, setMesas] = useState<Mesa[]>([]);
  const [numero, setNumero] = useState('');
  const [zona, setZona] = useState('Salón');
  const [capacidad, setCapacidad] = useState('4');
  const [error, setError] = useState('');

  const load = useCallback(() => {
    apiRequest<Mesa[]>('/mesas').then(setMesas).catch(() => undefined);
  }, []);
  useEffect(() => { load(); }, [load]);

  const crear = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/mesas', {
        method: 'POST',
        body: JSON.stringify({ numero, zona, capacidad: Number(capacidad) || 4 }),
      });
      setNumero('');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
  };

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Mesas y códigos QR</h1>
        <p className="mt-1 text-sm text-slate-500">Cada mesa tiene un QR único que abre el menú digital del cliente.</p>
      </div>

      <form onSubmit={crear} className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap gap-3 items-end">
        <div>
          <label className="block text-xs text-slate-600 mb-1">Número</label>
          <input required value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="7" className="w-24 rounded-lg border border-slate-200 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs text-slate-600 mb-1">Zona</label>
          <input value={zona} onChange={(e) => setZona(e.target.value)} className="w-36 rounded-lg border border-slate-200 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs text-slate-600 mb-1">Capacidad</label>
          <input type="number" min={1} value={capacidad} onChange={(e) => setCapacidad(e.target.value)} className="w-24 rounded-lg border border-slate-200 px-3 py-2 text-sm" />
        </div>
        <button type="submit" className="btn-accent rounded-lg px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
          <Plus className="w-4 h-4" />
          Agregar mesa
        </button>
        {error && <p className="w-full text-xs text-red-700">{error}</p>}
      </form>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {mesas.map((m) => (
          <div key={m.id} className="bg-white border border-slate-200 rounded-xl p-5 flex items-center gap-4">
            <div className="p-2 rounded-lg border border-slate-200 bg-white shrink-0">
              <QRCodeSVG value={`${window.location.origin}/m/${m.qrToken}`} size={72} />
            </div>
            <div className="flex-1 min-w-0 space-y-2">
              <div>
                <p className="font-display font-bold text-slate-900">Mesa {m.numero}</p>
                <p className="text-xs text-slate-500">{m.zona || 'Salón'} · {m.capacidad} pers.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => downloadFile(`/mesas/${m.id}/qr.png`, `mesa-${m.numero}-qr.png`)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  PNG
                </button>
                <Link
                  to={`/m/${m.qrToken}`}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  <ExternalLink className="w-3 h-3" />
                  Probar
                </Link>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ===== PRODUCTOS & CATEGORIAS =====
export function AdminProductosPage() {
  const currency = useAppStore((s) => s.session?.negocio?.moneda || 'USD');
  const [cats, setCats] = useState<Categoria[]>([]);
  const [prods, setProds] = useState<Producto[]>([]);
  const [catNombre, setCatNombre] = useState('');
  const [catEstacion, setCatEstacion] = useState<'cocina' | 'barra'>('barra');
  const [nombre, setNombre] = useState('');
  const [precio, setPrecio] = useState('');
  const [catId, setCatId] = useState('');
  const [controlaStock, setControlaStock] = useState(false);
  const [stockActual, setStockActual] = useState('0');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [c, p] = await Promise.all([
      apiRequest<Categoria[]>('/categorias'),
      apiRequest<Producto[]>('/productos'),
    ]);
    setCats(c);
    setProds(p);
    if (!catId && c[0]) setCatId(c[0].id);
  }, [catId]);

  useEffect(() => { load().catch(() => undefined); }, [load]);

  const crearCat = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/categorias', {
      method: 'POST',
      body: JSON.stringify({ nombre: catNombre, orden: cats.length + 1, estacion: catEstacion }),
    });
    setCatNombre('');
    load();
  };

  const crearProd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/productos', {
        method: 'POST',
        body: JSON.stringify({
          nombre,
          precio: Number(precio),
          categoriaId: catId || undefined,
          controlaStock,
          stockActual: controlaStock ? Number(stockActual) || 0 : 0,
          stockMinimo: controlaStock ? 5 : 0,
        }),
      });
      setNombre('');
      setPrecio('');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al crear producto');
    }
  };

  const eliminar = async (id: string) => {
    await apiRequest(`/productos/${id}`, { method: 'DELETE' });
    load();
  };

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Catálogo de productos</h1>
        <p className="mt-1 text-sm text-slate-500">Gestiona categorías, precios, estación de impresión y control de stock.</p>
      </div>

      <div className="grid lg:grid-cols-12 gap-5 items-start">
        <form onSubmit={crearCat} className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h2 className="font-display text-sm font-semibold text-slate-900">Categorías</h2>
          <div className="divide-y divide-slate-100">
            {cats.map((c) => (
              <div key={c.id} className="py-2 flex justify-between text-xs">
                <span className="font-medium text-slate-800">{c.nombre}</span>
                <span className="text-slate-500">{c.estacion || 'cocina'}</span>
              </div>
            ))}
          </div>
          <div className="pt-2 border-t border-slate-100 space-y-2">
            <input required value={catNombre} onChange={(e) => setCatNombre(e.target.value)} placeholder="Nueva categoría" className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs" />
            <select value={catEstacion} onChange={(e) => setCatEstacion(e.target.value as 'cocina' | 'barra')} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs bg-white">
              <option value="barra">Estación: Barra</option>
              <option value="cocina">Estación: Cocina</option>
            </select>
            <button type="submit" className="w-full rounded-lg border border-slate-300 py-2 text-xs font-medium hover:bg-slate-50 cursor-pointer">
              Crear categoría
            </button>
          </div>
        </form>

        <div className="lg:col-span-8 space-y-5">
          <form onSubmit={crearProd} className="bg-white border border-slate-200 rounded-xl p-5 grid sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
            <div className="sm:col-span-2">
              <label className="block text-xs text-slate-600 mb-1">Producto</label>
              <input required value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej. Flat White" className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Precio ({currency})</label>
              <input required type="number" step="0.01" min="0" value={precio} onChange={(e) => setPrecio(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums" />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Categoría</label>
              <select value={catId} onChange={(e) => setCatId(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
                {cats.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </select>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 sm:col-span-2">
              <input type="checkbox" checked={controlaStock} onChange={(e) => setControlaStock(e.target.checked)} />
              Controlar stock al pagar
            </label>
            {controlaStock && (
              <div>
                <label className="block text-xs text-slate-600 mb-1">Stock inicial</label>
                <input type="number" value={stockActual} onChange={(e) => setStockActual(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono" />
              </div>
            )}
            <button type="submit" className="btn-accent rounded-lg py-2 px-4 text-xs font-semibold cursor-pointer">
              Agregar producto
            </button>
            {error && <p className="sm:col-span-2 lg:col-span-4 text-xs text-red-700">{error}</p>}
          </form>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs text-slate-500">
                  <th className="py-3 px-4 font-medium">Producto</th>
                  <th className="py-3 px-4 font-medium">Categoría</th>
                  <th className="py-3 px-4 font-medium text-right">Precio</th>
                  <th className="py-3 px-4 font-medium text-right">Stock</th>
                  <th className="py-3 px-4"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {prods.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-medium text-slate-900">{p.nombre}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-500">{p.categoriaNombre}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatMoney(p.precio, currency)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-slate-600">
                      {p.controlaStock ? p.stockActual : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button onClick={() => eliminar(p.id)} className="text-slate-400 hover:text-red-600 cursor-pointer">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

// ===== INVENTARIO =====
export function AdminInventarioPage() {
  const [prods, setProds] = useState<(Producto & { bajoStock?: boolean })[]>([]);
  const [movs, setMovs] = useState<InventarioMovimiento[]>([]);
  const [prodSel, setProdSel] = useState('');
  const [tipo, setTipo] = useState<'compra' | 'ajuste' | 'merma' | 'devolucion'>('compra');
  const [cantidad, setCantidad] = useState('10');
  const [motivo, setMotivo] = useState('Reposición');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [p, m] = await Promise.all([
        apiRequest<(Producto & { bajoStock?: boolean })[]>('/inventario'),
        apiRequest<InventarioMovimiento[]>('/inventario/movimientos'),
      ]);
      setProds(p);
      setMovs(m);
      if (!prodSel && p[0]) setProdSel(p[0].id);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Inventario no disponible en tu plan');
    }
  }, [prodSel]);

  useEffect(() => { load(); }, [load]);

  const ajustar = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/inventario/ajuste', {
        method: 'POST',
        body: JSON.stringify({ productoId: prodSel, tipo, cantidad: Number(cantidad), motivo }),
      });
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
  };

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Inventario y movimientos</h1>
        <p className="mt-1 text-sm text-slate-500">El stock se descuenta automáticamente al confirmar el pago de una orden.</p>
      </div>

      {error && <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">{error}</div>}

      <form onSubmit={ajustar} className="bg-white border border-slate-200 rounded-xl p-4 grid sm:grid-cols-5 gap-3 items-end">
        <div className="sm:col-span-2">
          <label className="block text-xs text-slate-600 mb-1">Producto</label>
          <select value={prodSel} onChange={(e) => setProdSel(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
            {prods.map((p) => <option key={p.id} value={p.id}>{p.nombre} (Stock: {p.stockActual})</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs text-slate-600 mb-1">Tipo</label>
          <select value={tipo} onChange={(e) => setTipo(e.target.value as typeof tipo)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
            <option value="compra">Compra (+)</option>
            <option value="ajuste">Ajuste (+)</option>
            <option value="devolucion">Devolución (+)</option>
            <option value="merma">Merma (-)</option>
          </select>
        </div>
        <div>
          <label className="block text-xs text-slate-600 mb-1">Cantidad</label>
          <input type="number" step="0.01" required value={cantidad} onChange={(e) => setCantidad(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono" />
        </div>
        <button type="submit" className="btn-accent rounded-lg py-2 px-4 text-xs font-semibold cursor-pointer">
          Aplicar ajuste
        </button>
        <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo" className="sm:col-span-5 rounded-lg border border-slate-200 px-3 py-2 text-xs" />
      </form>

      <div className="grid lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 font-display text-sm font-semibold">Stock actual</div>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100">
              {prods.map((p) => (
                <tr key={p.id}>
                  <td className="py-2.5 px-4">
                    <p className="font-medium text-slate-900">{p.nombre}</p>
                    <p className="text-[11px] text-slate-500">{p.controlaStock ? `Mínimo: ${p.stockMinimo} ${p.unidad}` : 'Sin control de stock'}</p>
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {p.bajoStock && <AlertTriangle className="inline w-3.5 h-3.5 text-amber-600 mr-1.5" />}
                    <span className={p.bajoStock ? 'text-amber-700 font-semibold' : 'text-slate-900'}>
                      {p.controlaStock ? p.stockActual : '—'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 font-display text-sm font-semibold">Últimos movimientos</div>
          <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
            {movs.map((m) => (
              <div key={m.id} className="px-4 py-2.5 flex justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900 truncate">{m.productoNombre}</p>
                  <p className="text-slate-500">{m.tipo} · {m.motivo} · {formatDateTime(m.createdAt)}</p>
                </div>
                <span className={`font-mono font-semibold tabular-nums shrink-0 ${m.cantidad >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                  {m.cantidad >= 0 ? `+${m.cantidad}` : m.cantidad}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ===== USUARIOS =====
export function AdminUsuariosPage() {
  const sucursales = useAppStore((s) => s.session?.sucursales || []);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('Demo123!');
  const [rol, setRol] = useState<'gerente' | 'cajero' | 'mesero' | 'cocina'>('mesero');
  const [error, setError] = useState('');

  const load = useCallback(() => {
    apiRequest<Usuario[]>('/usuarios').then(setUsuarios).catch(() => undefined);
  }, []);
  useEffect(() => { load(); }, [load]);

  const crear = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/usuarios', {
        method: 'POST',
        body: JSON.stringify({
          nombre,
          email,
          password,
          rol,
          sucursalIds: sucursales.map((s) => s.id),
        }),
      });
      setNombre('');
      setEmail('');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
  };

  return (
    <div className="max-w-5xl space-y-6">
      <h1 className="font-display text-2xl font-bold text-slate-900">Usuarios y roles</h1>
      <form onSubmit={crear} className="bg-white border border-slate-200 rounded-xl p-4 grid sm:grid-cols-5 gap-3 items-end">
        <input required value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
        <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Correo" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
        <input required minLength={6} type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Contraseña" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
        <select value={rol} onChange={(e) => setRol(e.target.value as typeof rol)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
          <option value="mesero">Mesero</option>
          <option value="cajero">Cajero</option>
          <option value="cocina">Cocina</option>
          <option value="gerente">Gerente</option>
        </select>
        <button type="submit" className="btn-accent rounded-lg py-2 px-4 text-xs font-semibold cursor-pointer">Crear</button>
        {error && <p className="sm:col-span-5 text-xs text-red-700">{error}</p>}
      </form>
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-100 text-left text-xs text-slate-500">
              <th className="py-3 px-5 font-medium">Nombre</th>
              <th className="py-3 px-5 font-medium">Correo</th>
              <th className="py-3 px-5 font-medium">Rol</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {usuarios.map((u) => (
              <tr key={u.id}>
                <td className="py-3 px-5 font-medium text-slate-900">{u.nombre}</td>
                <td className="py-3 px-5 text-slate-600">{u.email}</td>
                <td className="py-3 px-5 text-xs text-slate-700">{ROL_LABEL[u.rol] || u.rol}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ===== SUCURSALES =====
export function AdminSucursalesPage() {
  const updateSucursales = useAppStore((s) => s.updateSucursales);
  const [sucs, setSucs] = useState<Sucursal[]>([]);
  const [nombre, setNombre] = useState('');
  const [direccion, setDireccion] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(() => {
    apiRequest<Sucursal[]>('/sucursales').then((list) => {
      setSucs(list);
      updateSucursales(list);
    });
  }, [updateSucursales]);
  useEffect(() => { load(); }, [load]);

  const crear = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/sucursales', { method: 'POST', body: JSON.stringify({ nombre, direccion }) });
      setNombre('');
      setDireccion('');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Límite de sucursales alcanzado');
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <h1 className="font-display text-2xl font-bold text-slate-900">Sucursales</h1>
      <form onSubmit={crear} className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap gap-3 items-end">
        <input required value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre de sucursal" className="flex-1 min-w-48 rounded-lg border border-slate-200 px-3 py-2 text-sm" />
        <input value={direccion} onChange={(e) => setDireccion(e.target.value)} placeholder="Dirección" className="flex-1 min-w-48 rounded-lg border border-slate-200 px-3 py-2 text-sm" />
        <button type="submit" className="btn-accent rounded-lg py-2 px-4 text-xs font-semibold cursor-pointer">Agregar</button>
        {error && <p className="w-full text-xs text-red-700">{error}</p>}
      </form>
      <div className="grid sm:grid-cols-2 gap-4">
        {sucs.map((s) => (
          <div key={s.id} className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="font-display font-semibold text-slate-900">{s.nombre}</p>
            <p className="text-xs text-slate-500 mt-1">{s.direccion || 'Sin dirección'} {s.telefono ? `· ${s.telefono}` : ''}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

// ===== IMPRESORAS =====
export function AdminImpresorasPage() {
  const [list, setList] = useState<Impresora[]>([]);
  const [nombre, setNombre] = useState('');
  const [tipo, setTipo] = useState<'red' | 'bluetooth'>('red');
  const [direccion, setDireccion] = useState('192.168.1.60:9100');
  const [estacion, setEstacion] = useState<'cocina' | 'barra' | 'caja' | 'general'>('caja');

  const load = useCallback(() => {
    apiRequest<Impresora[]>('/impresoras').then(setList).catch(() => undefined);
  }, []);
  useEffect(() => { load(); }, [load]);

  const crear = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/impresoras', { method: 'POST', body: JSON.stringify({ nombre, tipo, direccion, estacion }) });
    setNombre('');
    load();
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Impresoras térmicas (ESC/POS)</h1>
        <p className="mt-1 text-sm text-slate-500">En navegador se abre vista previa térmica; listo para enlazar Bluetooth o red TCP puerto 9100.</p>
      </div>
      <form onSubmit={crear} className="bg-white border border-slate-200 rounded-xl p-4 grid sm:grid-cols-5 gap-3 items-end">
        <input required value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
        <select value={tipo} onChange={(e) => setTipo(e.target.value as 'red' | 'bluetooth')} className="rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
          <option value="red">Red TCP</option>
          <option value="bluetooth">Bluetooth</option>
        </select>
        <input required value={direccion} onChange={(e) => setDireccion(e.target.value)} placeholder="IP:9100 o BT" className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono" />
        <select value={estacion} onChange={(e) => setEstacion(e.target.value as typeof estacion)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
          <option value="cocina">Cocina</option>
          <option value="barra">Barra</option>
          <option value="caja">Caja</option>
          <option value="general">General</option>
        </select>
        <button type="submit" className="btn-accent rounded-lg py-2 px-4 text-xs font-semibold cursor-pointer">Agregar</button>
      </form>
      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
        {list.map((imp) => (
          <div key={imp.id} className="p-4 flex items-center justify-between gap-4">
            <div>
              <p className="font-medium text-sm text-slate-900">{imp.nombre}</p>
              <p className="text-xs text-slate-500 font-mono">{imp.tipo} · {imp.direccion} · Estación: {imp.estacion}</p>
            </div>
            <button
              onClick={() => apiRequest(`/impresoras/${imp.id}`, { method: 'DELETE' }).then(load)}
              className="text-slate-400 hover:text-red-600 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

// ===== CONFIGURACIÓN DEL NEGOCIO =====
export function AdminNegocioPage() {
  const negocio = useAppStore((s) => s.session?.negocio);
  const updateNegocio = useAppStore((s) => s.updateNegocio);
  const [form, setForm] = useState<Partial<Negocio>>(negocio || {});
  const [acento, setAcento] = useState(negocio?.configJson?.acento || '#0f766e');
  const [saved, setSaved] = useState(false);

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    const updated = await apiRequest<Negocio>('/negocio', {
      method: 'PATCH',
      body: JSON.stringify({
        nombre: form.nombre,
        tipoNegocio: form.tipoNegocio,
        moneda: form.moneda,
        impuestoPct: Number(form.impuestoPct ?? 0),
        propinaSugeridaPct: Number(form.propinaSugeridaPct ?? 0),
        impresionHabilitada: Boolean(form.impresionHabilitada),
        requiereTurnoAbierto: Boolean(form.requiereTurnoAbierto),
        configJson: { acento },
      }),
    });
    updateNegocio(updated);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Configuración del negocio</h1>
        <p className="mt-1 text-sm text-slate-500">Moneda, impuestos, propina sugerida, impresión térmica y color de acento.</p>
      </div>

      <form onSubmit={guardar} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Nombre</label>
            <input value={form.nombre || ''} onChange={(e) => setForm({ ...form, nombre: e.target.value })} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Moneda</label>
            <select value={form.moneda || 'USD'} onChange={(e) => setForm({ ...form, moneda: e.target.value })} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
              <option value="USD">USD ($)</option>
              <option value="EUR">EUR (€)</option>
              <option value="MXN">MXN ($)</option>
              <option value="CUP">CUP ($)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Impuesto (%)</label>
            <input type="number" step="0.1" value={form.impuestoPct ?? 0} onChange={(e) => setForm({ ...form, impuestoPct: Number(e.target.value) })} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Propina sugerida (%)</label>
            <input type="number" step="0.1" value={form.propinaSugeridaPct ?? 0} onChange={(e) => setForm({ ...form, propinaSugeridaPct: Number(e.target.value) })} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono" />
          </div>
        </div>

        <div className="space-y-2.5 pt-2 border-t border-slate-100">
          <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
            <input type="checkbox" checked={Boolean(form.impresionHabilitada)} onChange={(e) => setForm({ ...form, impresionHabilitada: e.target.checked })} />
            Habilitar impresión térmica de comandas y recibos
          </label>
          <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
            <input type="checkbox" checked={Boolean(form.requiereTurnoAbierto)} onChange={(e) => setForm({ ...form, requiereTurnoAbierto: e.target.checked })} />
            Requerir turno de caja abierto para permitir cobros
          </label>
        </div>

        <div className="pt-2 border-t border-slate-100">
          <p className="text-xs font-medium text-slate-700 mb-2">Color de acento de la interfaz</p>
          <div className="flex flex-wrap gap-2">
            {ACCENT_PRESETS.map((p) => (
              <button
                key={p.color}
                type="button"
                onClick={() => setAcento(p.color)}
                className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  acento === p.color ? 'border-slate-900 bg-slate-50' : 'border-slate-200'
                }`}
              >
                <span className="w-3 h-3 rounded-full" style={{ backgroundColor: p.color }} />
                {p.name}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3 pt-2">
          <button type="submit" className="btn-accent rounded-lg px-5 py-2.5 text-sm font-semibold cursor-pointer">
            Guardar cambios
          </button>
          {saved && <span className="text-xs font-medium text-emerald-700">Configuración guardada</span>}
        </div>
      </form>
    </div>
  );
}
