export type TipoNegocio = 'cafeteria' | 'restaurante' | 'bar' | 'foodcourt' | 'otro';
export type OrigenRegistro = 'manual' | 'auto_registro';
export type RolUsuario = 'admin' | 'gerente' | 'cajero' | 'mesero' | 'cocina';
export type TipoModificador = 'single' | 'multi';
export type OrigenPedido = 'mesero' | 'qr_cliente';
export type EstadoPedido =
  | 'abierto'
  | 'enviado'
  | 'preparando'
  | 'listo'
  | 'por_cobrar'
  | 'pagado'
  | 'anulado';
export type EstadoItem = 'enviado' | 'preparando' | 'listo';
export type MetodoPago = 'efectivo' | 'tarjeta' | 'transferencia' | 'mixto';
export type TipoMovInv = 'venta' | 'ajuste' | 'compra' | 'merma' | 'devolucion';
export type EstadoCaja = 'abierta' | 'cerrada';
export type TipoMovCaja = 'venta_efectivo' | 'retiro' | 'ingreso' | 'gasto';
export type TipoImpresora = 'bluetooth' | 'red';
export type EstacionImpresora = 'cocina' | 'barra' | 'caja' | 'general';
export type ResultadoSync = 'ok' | 'duplicado' | 'conflicto' | 'error';
export type TipoPeriodo = 'mensual' | 'anual' | 'unico';
export type EstadoSuscripcion =
  | 'pendiente_pago'
  | 'activa'
  | 'vencida'
  | 'suspendida'
  | 'cancelada';
export type MetodoPagoSuscripcion = 'transferencia' | 'efectivo' | 'paypal';
export type EstadoPagoSuscripcion = 'pendiente' | 'aprobado' | 'rechazado' | 'reembolsado';
export type EstadoSolicitud = 'pendiente' | 'aprobada' | 'rechazada';

export type FeatureKey =
  | 'qr_cliente'
  | 'cocina'
  | 'impresion'
  | 'offline'
  | 'dividir_cuenta'
  | 'pago_mixto'
  | 'inventario'
  | 'reportes_avanzados'
  | 'multi_sucursal'
  | 'cierre_caja';

export type LimiteKey = 'max_sucursales' | 'max_mesas' | 'max_productos' | 'max_usuarios';

export interface PlanFeatures {
  qr_cliente: boolean;
  cocina: boolean;
  impresion: boolean;
  offline: boolean;
  dividir_cuenta: boolean;
  pago_mixto: boolean;
  inventario: boolean;
  reportes_avanzados: boolean;
  multi_sucursal: boolean;
  cierre_caja: boolean;
}

export interface PlanLimites {
  max_sucursales: number | null;
  max_mesas: number | null;
  max_productos: number | null;
  max_usuarios: number | null;
}

export interface PlataformaAdmin {
  id: string;
  email: string;
  passwordHash: string;
  nombre: string;
  activo: boolean;
  createdAt: string;
}

export interface NegocioConfig {
  acento?: string;
  override?: {
    graciaDias?: number;
  };
  impresoraTicketFooter?: string;
}

export interface Negocio {
  id: string;
  nombre: string;
  tipoNegocio: TipoNegocio;
  moneda: string;
  impuestoPct: number;
  propinaSugeridaPct: number;
  impresionHabilitada: boolean;
  requiereTurnoAbierto: boolean;
  configJson: NegocioConfig;
  onboardingCompletado: boolean;
  origenRegistro: OrigenRegistro;
  creadoPorAdmin: boolean;
  createdAt: string;
}

export interface Sucursal {
  id: string;
  negocioId: string;
  nombre: string;
  direccion?: string | null;
  telefono?: string | null;
  activa: boolean;
  createdAt: string;
}

export interface Usuario {
  id: string;
  negocioId: string;
  email: string;
  passwordHash?: string;
  nombre: string;
  rol: RolUsuario;
  activo: boolean;
  createdAt: string;
  sucursalIds?: string[];
}

export interface UsuarioSucursal {
  usuarioId: string;
  sucursalId: string;
}

export interface Mesa {
  id: string;
  sucursalId: string;
  numero: string;
  zona?: string | null;
  capacidad: number;
  qrToken: string;
  activa: boolean;
}

export interface Categoria {
  id: string;
  negocioId: string;
  nombre: string;
  orden: number;
  activa: boolean;
  estacion?: EstacionImpresora;
}

export interface ModificadorOpcion {
  nombre: string;
  precio_extra: number;
}

export interface Modificador {
  id: string;
  productoId: string;
  nombre: string;
  tipo: TipoModificador;
  requerido: boolean;
  opciones: ModificadorOpcion[];
}

export interface Producto {
  id: string;
  negocioId: string;
  categoriaId?: string | null;
  nombre: string;
  descripcion?: string | null;
  precio: number;
  imagenUrl?: string | null;
  disponible: boolean;
  controlaStock: boolean;
  stockActual: number;
  stockMinimo: number;
  unidad: string;
  createdAt: string;
  modificadores?: Modificador[];
  categoriaNombre?: string;
}

export interface ModificadorSeleccionado {
  modificadorId: string;
  modificadorNombre: string;
  opcionNombre: string;
  precioExtra: number;
}

export interface PedidoItem {
  id: string;
  pedidoId: string;
  productoId: string;
  nombreSnapshot: string;
  precioSnapshot: number;
  cantidad: number;
  modificadoresJson: ModificadorSeleccionado[];
  notas?: string | null;
  estadoItem: EstadoItem;
  enviadoCocina: boolean;
  syncId: string;
  estacion?: EstacionImpresora;
}

export interface Pedido {
  id: string;
  sucursalId: string;
  mesaId: string;
  mesaNumero?: string;
  mesaZona?: string | null;
  meseroId?: string | null;
  meseroNombre?: string | null;
  origen: OrigenPedido;
  estado: EstadoPedido;
  subtotal: number;
  impuesto: number;
  propina: number;
  total: number;
  syncId: string;
  deviceId?: string | null;
  createdAt: string;
  updatedAt: string;
  items?: PedidoItem[];
  pagos?: Pago[];
  codigoCorto?: string;
}

export interface PagoDetalle {
  id: string;
  pagoId: string;
  metodo: Exclude<MetodoPago, 'mixto'>;
  monto: number;
}

export interface Pago {
  id: string;
  pedidoId: string;
  monto: number;
  metodo: MetodoPago;
  recibido?: number | null;
  cambio?: number | null;
  usuarioId?: string | null;
  syncId: string;
  createdAt: string;
  detalles?: PagoDetalle[];
}

export interface InventarioMovimiento {
  id: string;
  sucursalId: string;
  productoId: string;
  productoNombre?: string;
  tipo: TipoMovInv;
  cantidad: number;
  pedidoId?: string | null;
  usuarioId?: string | null;
  usuarioNombre?: string | null;
  motivo?: string | null;
  syncId: string;
  createdAt: string;
}

export interface TurnoCaja {
  id: string;
  sucursalId: string;
  usuarioId: string;
  usuarioNombre?: string;
  estado: EstadoCaja;
  montoInicial: number;
  montoEsperado?: number | null;
  montoContado?: number | null;
  diferencia?: number | null;
  abiertoAt: string;
  cerradoAt?: string | null;
  movimientos?: CajaMovimiento[];
}

export interface CajaMovimiento {
  id: string;
  turnoId: string;
  tipo: TipoMovCaja;
  monto: number;
  referencia?: string | null;
  usuarioId?: string | null;
  pagoId?: string | null;
  createdAt: string;
}

export interface Impresora {
  id: string;
  sucursalId: string;
  nombre: string;
  tipo: TipoImpresora;
  direccion: string;
  estacion: EstacionImpresora;
  activa: boolean;
}

export interface SyncLog {
  id: string;
  sucursalId: string;
  deviceId?: string | null;
  entidad: string;
  syncId: string;
  operacion: string;
  payload?: unknown;
  resultado: ResultadoSync;
  createdAt: string;
}

export interface Auditoria {
  id: string;
  sucursalId?: string | null;
  usuarioId?: string | null;
  accion: string;
  entidad: string;
  entidadId: string;
  motivo?: string | null;
  payload?: unknown;
  createdAt: string;
}

export interface PlanPrecio {
  id: string;
  planId: string;
  moneda: string;
  monto: number;
  activo: boolean;
}

export interface Plan {
  id: string;
  codigo: string;
  nombre: string;
  descripcion?: string | null;
  precioBase: number;
  monedaBase: string;
  tipoPeriodo: TipoPeriodo;
  orden: number;
  activo: boolean;
  esPublico: boolean;
  trialDias: number;
  graciaDias: number;
  permiteManual: boolean;
  permitePaypal: boolean;
  featuresJson: PlanFeatures;
  limitesJson: PlanLimites;
  paypalPlanId?: string | null;
  createdAt: string;
  precios?: PlanPrecio[];
}

export interface Suscripcion {
  id: string;
  negocioId: string;
  planId: string;
  estado: EstadoSuscripcion;
  metodoPago: MetodoPagoSuscripcion;
  esTrial: boolean;
  trialFinalizaAt?: string | null;
  periodoInicio?: string | null;
  periodoFin?: string | null;
  autoRenovar: boolean;
  paypalSubscriptionId?: string | null;
  paypalOrderId?: string | null;
  montoPagado?: number | null;
  moneda: string;
  createdAt: string;
  updatedAt: string;
  plan?: Plan;
  diasRestantes?: number | null;
  enGracia?: boolean;
  graciaDiasEfectivos?: number;
}

export interface PagoSuscripcion {
  id: string;
  suscripcionId: string;
  negocioId: string;
  negocioNombre?: string;
  planNombre?: string;
  monto: number;
  moneda: string;
  metodo: MetodoPagoSuscripcion;
  estado: EstadoPagoSuscripcion;
  referenciaExterna?: string | null;
  comprobanteUrl?: string | null;
  notas?: string | null;
  numeroFactura?: string | null;
  aprobadoPorId?: string | null;
  aprobadoAt?: string | null;
  createdAt: string;
}

export interface SolicitudSuscripcion {
  id: string;
  negocioId: string;
  negocioNombre?: string;
  negocioMoneda?: string;
  planId: string;
  planNombre?: string;
  montoEstimado?: number | null;
  moneda?: string;
  metodo: MetodoPagoSuscripcion;
  estado: EstadoSolicitud;
  comprobanteUrl?: string | null;
  notas?: string | null;
  procesadaPorId?: string | null;
  procesadaAt?: string | null;
  createdAt: string;
}

export interface WebhookLog {
  id: string;
  proveedor: string;
  evento: string;
  payload: unknown;
  procesado: boolean;
  error?: string | null;
  createdAt: string;
}

export interface ContadorFactura {
  id: string;
  anio: number;
  ultimo: number;
  updatedAt: string;
}

export interface ImpersonacionLog {
  id: string;
  superAdminId: string;
  negocioId: string;
  motivo?: string | null;
  iniciadaAt: string;
  finalizadaAt?: string | null;
  ip?: string | null;
}

export interface PrintJob {
  id: string;
  tipo: 'comanda' | 'recibo';
  estacion: EstacionImpresora;
  impresoraNombre: string;
  impresoraDireccion: string;
  titulo: string;
  negocioNombre: string;
  mesaNumero?: string;
  meseroNombre?: string;
  pedidoId: string;
  codigoCorto: string;
  timestamp: string;
  items: {
    cantidad: number;
    nombre: string;
    precio: number;
    modificadores: string[];
    notas?: string | null;
  }[];
  subtotal?: number;
  impuesto?: number;
  propina?: number;
  total?: number;
  metodoPago?: string;
  recibido?: number | null;
  cambio?: number | null;
  footer?: string;
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  usuario: {
    id: string;
    email: string;
    nombre: string;
    rol: RolUsuario;
    negocioId: string;
    impersonatedBy?: string;
    impersonationLogId?: string;
  };
  negocio: Negocio;
  sucursales: Sucursal[];
  suscripcion: Suscripcion | null;
}

export interface SuperAuthSession {
  accessToken: string;
  refreshToken: string;
  admin: {
    id: string;
    email: string;
    nombre: string;
  };
}
