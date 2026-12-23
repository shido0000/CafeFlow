import type {
  DatabaseSchema,
} from './store.ts';
import type {
  Plan,
  Suscripcion,
  Negocio,
  Pedido,
  PlanFeatures,
  PlanLimites,
  FeatureKey,
  LimiteKey,
  TipoPeriodo,
  PrintJob,
  EstacionImpresora,
} from '../src/types/cafeflow.ts';
import { uuid } from './store.ts';

export class HttpError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function normalizeEmail(email: string): string {
  return email
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function round2(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function hydratePlan(db: DatabaseSchema, plan: Plan): Plan {
  return {
    ...plan,
    precios: db.planPrecios.filter((pp) => pp.planId === plan.id && pp.activo),
  };
}

export function resolverPrecio(
  db: DatabaseSchema,
  planId: string,
  moneda: string
): { monto: number; moneda: string } | null {
  const precio = db.planPrecios.find(
    (pp) => pp.planId === planId && pp.moneda.toUpperCase() === moneda.toUpperCase() && pp.activo
  );
  if (!precio) return null;
  return { monto: Number(precio.monto), moneda: precio.moneda };
}

export function calcularPeriodoFin(inicio: Date, tipoPeriodo: TipoPeriodo): Date | null {
  if (tipoPeriodo === 'unico') return null;
  const fin = new Date(inicio.getTime());
  if (tipoPeriodo === 'mensual') fin.setMonth(fin.getMonth() + 1);
  else if (tipoPeriodo === 'anual') fin.setFullYear(fin.getFullYear() + 1);
  return fin;
}

export function getGraciaDias(negocio: Negocio | undefined, plan: Plan | undefined): number {
  const override = negocio?.configJson?.override?.graciaDias;
  if (typeof override === 'number' && !Number.isNaN(override)) return override;
  if (plan && typeof plan.graciaDias === 'number') return plan.graciaDias;
  const envDefault = Number(process.env.GRACIA_DIAS_DEFAULT || '5');
  return Number.isNaN(envDefault) ? 5 : envDefault;
}

export function getSuscripcionActual(db: DatabaseSchema, negocioId: string): Suscripcion | null {
  const subs = db.suscripciones
    .filter((s) => s.negocioId === negocioId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  if (subs.length === 0) return null;
  const sub = subs[0];
  const planRaw = db.planes.find((p) => p.id === sub.planId);
  const plan = planRaw ? hydratePlan(db, planRaw) : undefined;
  const negocio = db.negocios.find((n) => n.id === negocioId);
  const graciaDiasEfectivos = getGraciaDias(negocio, planRaw);

  let diasRestantes: number | null = null;
  let enGracia = false;
  let estado = sub.estado;

  const fechaFinStr = sub.esTrial ? sub.trialFinalizaAt || sub.periodoFin : sub.periodoFin;
  if (fechaFinStr) {
    const diffMs = new Date(fechaFinStr).getTime() - Date.now();
    diasRestantes = Math.ceil(diffMs / 86400000);
    if (diasRestantes < 0 && estado === 'activa') {
      if (Math.abs(diasRestantes) <= graciaDiasEfectivos) {
        estado = 'vencida';
        enGracia = true;
      } else {
        estado = 'suspendida';
      }
    }
  }

  return {
    ...sub,
    estado,
    plan,
    diasRestantes,
    enGracia,
    graciaDiasEfectivos,
  };
}

export function assertFeature(db: DatabaseSchema, negocioId: string, feature: FeatureKey): void {
  const sub = getSuscripcionActual(db, negocioId);
  if (!sub || !sub.plan) {
    throw new HttpError(403, 'SUSCRIPCION_INACTIVA', 'Tu negocio no tiene una suscripción activa.');
  }
  if (sub.estado === 'suspendida' || sub.estado === 'cancelada') {
    throw new HttpError(403, 'SUSCRIPCION_INACTIVA', 'Tu suscripción está suspendida.');
  }
  const features = sub.plan.featuresJson as PlanFeatures;
  if (!features[feature]) {
    throw new HttpError(
      403,
      `FEATURE_NO_DISPONIBLE:${feature}`,
      `La función "${feature}" no está incluida en el plan ${sub.plan.nombre}.`
    );
  }
}

export function contarRecurso(db: DatabaseSchema, negocioId: string, key: LimiteKey): number {
  const sucIds = new Set(db.sucursales.filter((s) => s.negocioId === negocioId).map((s) => s.id));
  switch (key) {
    case 'max_sucursales':
      return sucIds.size;
    case 'max_mesas':
      return db.mesas.filter((m) => sucIds.has(m.sucursalId) && m.activa).length;
    case 'max_productos':
      return db.productos.filter((p) => p.negocioId === negocioId).length;
    case 'max_usuarios':
      return db.usuarios.filter((u) => u.negocioId === negocioId && u.activo).length;
  }
}

export function assertLimite(db: DatabaseSchema, negocioId: string, key: LimiteKey): void {
  const sub = getSuscripcionActual(db, negocioId);
  if (!sub || !sub.plan) {
    throw new HttpError(403, 'SUSCRIPCION_INACTIVA', 'Sin suscripción activa.');
  }
  const limites = sub.plan.limitesJson as PlanLimites;
  const max = limites[key];
  if (max === null || max === undefined) return; // ilimitado
  const actual = contarRecurso(db, negocioId, key);
  if (actual >= max) {
    throw new HttpError(
      403,
      `LIMITE_ALCANZADO:${key}`,
      `Has alcanzado el límite de ${max} (${key}) en el plan ${sub.plan.nombre}.`
    );
  }
}

export function validarDowngradeLimites(
  db: DatabaseSchema,
  negocioId: string,
  planDestino: Plan
): Record<string, { actual: number; limite: number }> {
  const excesos: Record<string, { actual: number; limite: number }> = {};
  const keys: LimiteKey[] = ['max_sucursales', 'max_mesas', 'max_productos', 'max_usuarios'];
  for (const key of keys) {
    const max = planDestino.limitesJson[key];
    if (max === null || max === undefined) continue;
    const actual = contarRecurso(db, negocioId, key);
    if (actual > max) {
      excesos[key] = { actual, limite: max };
    }
  }
  return excesos;
}

export function hydratePedido(db: DatabaseSchema, pedido: Pedido): Pedido {
  const mesa = db.mesas.find((m) => m.id === pedido.mesaId);
  const mesero = pedido.meseroId ? db.usuarios.find((u) => u.id === pedido.meseroId) : undefined;
  const items = db.pedidoItems
    .filter((i) => i.pedidoId === pedido.id)
    .map((item) => {
      const prod = db.productos.find((p) => p.id === item.productoId);
      const cat = prod?.categoriaId ? db.categorias.find((c) => c.id === prod.categoriaId) : undefined;
      return {
        ...item,
        estacion: (cat?.estacion || 'cocina') as EstacionImpresora,
      };
    });
  const pagos = db.pagos
    .filter((p) => p.pedidoId === pedido.id)
    .map((pago) => ({
      ...pago,
      detalles: db.pagoDetalles.filter((d) => d.pagoId === pago.id),
    }));
  return {
    ...pedido,
    mesaNumero: mesa?.numero || '?',
    mesaZona: mesa?.zona || null,
    meseroNombre: mesero?.nombre || (pedido.origen === 'qr_cliente' ? 'Cliente QR' : null),
    items,
    pagos,
    codigoCorto: pedido.id.slice(-6).toUpperCase(),
  };
}

export function recalcularPedido(db: DatabaseSchema, pedido: Pedido, propinaOverride?: number): void {
  const suc = db.sucursales.find((s) => s.id === pedido.sucursalId);
  const negocio = suc ? db.negocios.find((n) => n.id === suc.negocioId) : undefined;
  const items = db.pedidoItems.filter((i) => i.pedidoId === pedido.id);

  const subtotal = round2(
    items.reduce((acc, item) => {
      const modExtra = (item.modificadoresJson || []).reduce(
        (m, opt) => m + Number(opt.precioExtra || 0),
        0
      );
      return acc + (Number(item.precioSnapshot) + modExtra) * Number(item.cantidad);
    }, 0)
  );

  const impPct = Number(negocio?.impuestoPct || 0);
  const propPct = Number(negocio?.propinaSugeridaPct || 0);
  const impuesto = round2(subtotal * (impPct / 100));
  const propina =
    typeof propinaOverride === 'number'
      ? round2(Math.max(0, propinaOverride))
      : pedido.propina > 0
      ? round2(pedido.propina)
      : round2(subtotal * (propPct / 100));

  pedido.subtotal = subtotal;
  pedido.impuesto = impuesto;
  pedido.propina = propina;
  pedido.total = round2(subtotal + impuesto + propina);
  pedido.updatedAt = new Date().toISOString();
}

export function generarTrabajosComanda(db: DatabaseSchema, pedido: Pedido): PrintJob[] {
  const suc = db.sucursales.find((s) => s.id === pedido.sucursalId);
  const negocio = suc ? db.negocios.find((n) => n.id === suc.negocioId) : undefined;
  if (!negocio?.impresionHabilitada) return [];

  const hydrated = hydratePedido(db, pedido);
  const impresorasActivas = db.impresoras.filter(
    (imp) => imp.sucursalId === pedido.sucursalId && imp.activa
  );
  if (impresorasActivas.length === 0) return [];

  const groups: Record<string, typeof hydrated.items> = {};
  for (const item of hydrated.items || []) {
    const est = item.estacion || 'cocina';
    groups[est] = groups[est] || [];
    groups[est]!.push(item);
  }

  const jobs: PrintJob[] = [];
  for (const [estacion, items] of Object.entries(groups)) {
    const imp =
      impresorasActivas.find((i) => i.estacion === estacion) ||
      impresorasActivas.find((i) => i.estacion === 'general') ||
      impresorasActivas[0];
    const job: PrintJob = {
      id: uuid(),
      tipo: 'comanda',
      estacion: estacion as EstacionImpresora,
      impresoraNombre: imp.nombre,
      impresoraDireccion: imp.direccion,
      titulo: `COMANDA — ${estacion.toUpperCase()}`,
      negocioNombre: negocio.nombre,
      mesaNumero: hydrated.mesaNumero,
      meseroNombre: hydrated.meseroNombre || undefined,
      pedidoId: pedido.id,
      codigoCorto: hydrated.codigoCorto || pedido.id.slice(-6).toUpperCase(),
      timestamp: new Date().toISOString(),
      items: (items || []).map((i) => ({
        cantidad: i.cantidad,
        nombre: i.nombreSnapshot,
        precio: i.precioSnapshot,
        modificadores: (i.modificadoresJson || []).map((m) => m.opcionNombre),
        notas: i.notas,
      })),
    };
    console.log(`[IMPRESION COMANDA -> ${imp.nombre} (${imp.direccion})]`, job.codigoCorto, job.items.length, 'items');
    jobs.push(job);
  }
  return jobs;
}

export function generarTrabajoRecibo(
  db: DatabaseSchema,
  pedido: Pedido,
  metodoPago: string,
  recibido?: number | null,
  cambio?: number | null
): PrintJob | null {
  const suc = db.sucursales.find((s) => s.id === pedido.sucursalId);
  const negocio = suc ? db.negocios.find((n) => n.id === suc.negocioId) : undefined;
  if (!negocio?.impresionHabilitada) return null;

  const imp =
    db.impresoras.find((i) => i.sucursalId === pedido.sucursalId && i.activa && i.estacion === 'caja') ||
    db.impresoras.find((i) => i.sucursalId === pedido.sucursalId && i.activa);

  const hydrated = hydratePedido(db, pedido);
  const job: PrintJob = {
    id: uuid(),
    tipo: 'recibo',
    estacion: imp?.estacion || 'caja',
    impresoraNombre: imp?.nombre || 'Recibo Web',
    impresoraDireccion: imp?.direccion || 'Navegador / ESC-POS',
    titulo: 'RECIBO DE VENTA',
    negocioNombre: negocio.nombre,
    mesaNumero: hydrated.mesaNumero,
    meseroNombre: hydrated.meseroNombre || undefined,
    pedidoId: pedido.id,
    codigoCorto: hydrated.codigoCorto || pedido.id.slice(-6).toUpperCase(),
    timestamp: new Date().toISOString(),
    items: (hydrated.items || []).map((i) => ({
      cantidad: i.cantidad,
      nombre: i.nombreSnapshot,
      precio: i.precioSnapshot,
      modificadores: (i.modificadoresJson || []).map((m) => m.opcionNombre),
      notas: i.notas,
    })),
    subtotal: hydrated.subtotal,
    impuesto: hydrated.impuesto,
    propina: hydrated.propina,
    total: hydrated.total,
    metodoPago,
    recibido,
    cambio,
    footer: negocio.configJson?.impresoraTicketFooter || '¡Gracias por su preferencia!',
  };
  console.log(`[IMPRESION RECIBO -> ${job.impresoraNombre}]`, job.codigoCorto, job.total);
  return job;
}
