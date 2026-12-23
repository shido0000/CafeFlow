import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import type {
  PlataformaAdmin,
  Negocio,
  Sucursal,
  Usuario,
  UsuarioSucursal,
  Mesa,
  Categoria,
  Producto,
  Modificador,
  Pedido,
  PedidoItem,
  Pago,
  PagoDetalle,
  InventarioMovimiento,
  TurnoCaja,
  CajaMovimiento,
  Impresora,
  SyncLog,
  Auditoria,
  Plan,
  PlanPrecio,
  Suscripcion,
  PagoSuscripcion,
  SolicitudSuscripcion,
  WebhookLog,
  ContadorFactura,
  ImpersonacionLog,
} from '../src/types/cafeflow.ts';

export interface DatabaseSchema {
  plataformaAdmins: PlataformaAdmin[];
  negocios: Negocio[];
  sucursales: Sucursal[];
  usuarios: Usuario[];
  usuarioSucursales: UsuarioSucursal[];
  mesas: Mesa[];
  categorias: Categoria[];
  productos: Producto[];
  modificadores: Modificador[];
  pedidos: Pedido[];
  pedidoItems: PedidoItem[];
  pagos: Pago[];
  pagoDetalles: PagoDetalle[];
  inventarioMovimientos: InventarioMovimiento[];
  turnosCaja: TurnoCaja[];
  cajaMovimientos: CajaMovimiento[];
  impresoras: Impresora[];
  syncLogs: SyncLog[];
  auditorias: Auditoria[];
  planes: Plan[];
  planPrecios: PlanPrecio[];
  suscripciones: Suscripcion[];
  pagosSuscripcion: PagoSuscripcion[];
  solicitudesSuscripcion: SolicitudSuscripcion[];
  webhookLogs: WebhookLog[];
  contadoresFactura: ContadorFactura[];
  impersonacionLogs: ImpersonacionLog[];
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_PATH = path.join(DATA_DIR, 'cafeflow-db.json');

export const uuid = () => crypto.randomUUID();

function createSeedDatabase(): DatabaseSchema {
  const now = new Date();
  const iso = (d: Date) => d.toISOString();
  const daysAgo = (n: number, hoursOffset = 0) =>
    new Date(now.getTime() - n * 86400000 - hoursOffset * 3600000);
  const daysAhead = (n: number) => new Date(now.getTime() + n * 86400000);

  const superAdminPass = bcrypt.hashSync('SuperAdmin123!', 10);
  const demoPass = bcrypt.hashSync('Demo123!', 10);

  const superAdmin: PlataformaAdmin = {
    id: 'pa-super-1',
    email: 'super@cafeflow.com',
    passwordHash: superAdminPass,
    nombre: 'Super Admin CafeFlow',
    activo: true,
    createdAt: iso(daysAgo(120)),
  };

  // Plans
  const planBasicoId = 'plan-basico';
  const planProId = 'plan-profesional';
  const planPremiumId = 'plan-premium';
  const planLifetimeId = 'plan-lifetime';

  const planes: Plan[] = [
    {
      id: planBasicoId,
      codigo: 'basico',
      nombre: 'Básico',
      descripcion: 'Ideal para cafeterías pequeñas y puestos con un único punto de cobro.',
      precioBase: 19,
      monedaBase: 'USD',
      tipoPeriodo: 'mensual',
      orden: 1,
      activo: true,
      esPublico: true,
      trialDias: 0,
      graciaDias: 5,
      permiteManual: true,
      permitePaypal: true,
      featuresJson: {
        qr_cliente: false,
        cocina: false,
        impresion: false,
        offline: false,
        dividir_cuenta: false,
        pago_mixto: true,
        inventario: false,
        reportes_avanzados: false,
        multi_sucursal: false,
        cierre_caja: true,
      },
      limitesJson: {
        max_sucursales: 1,
        max_mesas: 10,
        max_productos: 50,
        max_usuarios: 5,
      },
      createdAt: iso(daysAgo(120)),
    },
    {
      id: planProId,
      codigo: 'profesional',
      nombre: 'Profesional',
      descripcion: 'Operación completa con menú QR, cocina en vivo, offline-first e inventario.',
      precioBase: 49,
      monedaBase: 'USD',
      tipoPeriodo: 'mensual',
      orden: 2,
      activo: true,
      esPublico: true,
      trialDias: 14,
      graciaDias: 7,
      permiteManual: true,
      permitePaypal: true,
      featuresJson: {
        qr_cliente: true,
        cocina: true,
        impresion: true,
        offline: true,
        dividir_cuenta: true,
        pago_mixto: true,
        inventario: true,
        reportes_avanzados: false,
        multi_sucursal: false,
        cierre_caja: true,
      },
      limitesJson: {
        max_sucursales: 1,
        max_mesas: 30,
        max_productos: 200,
        max_usuarios: 15,
      },
      createdAt: iso(daysAgo(120)),
    },
    {
      id: planPremiumId,
      codigo: 'premium',
      nombre: 'Premium',
      descripcion: 'Para cadenas multi-sucursal, restaurantes y food courts de alto volumen.',
      precioBase: 99,
      monedaBase: 'USD',
      tipoPeriodo: 'mensual',
      orden: 3,
      activo: true,
      esPublico: true,
      trialDias: 14,
      graciaDias: 7,
      permiteManual: true,
      permitePaypal: true,
      featuresJson: {
        qr_cliente: true,
        cocina: true,
        impresion: true,
        offline: true,
        dividir_cuenta: true,
        pago_mixto: true,
        inventario: true,
        reportes_avanzados: true,
        multi_sucursal: true,
        cierre_caja: true,
      },
      limitesJson: {
        max_sucursales: 5,
        max_mesas: null,
        max_productos: 1000,
        max_usuarios: 50,
      },
      createdAt: iso(daysAgo(120)),
    },
    {
      id: planLifetimeId,
      codigo: 'lifetime',
      nombre: 'Lifetime',
      descripcion: 'Licencia de pago único con todas las capacidades de una sucursal.',
      precioBase: 499,
      monedaBase: 'USD',
      tipoPeriodo: 'unico',
      orden: 4,
      activo: true,
      esPublico: true,
      trialDias: 0,
      graciaDias: 0,
      permiteManual: true,
      permitePaypal: true,
      featuresJson: {
        qr_cliente: true,
        cocina: true,
        impresion: true,
        offline: true,
        dividir_cuenta: true,
        pago_mixto: true,
        inventario: true,
        reportes_avanzados: true,
        multi_sucursal: false,
        cierre_caja: true,
      },
      limitesJson: {
        max_sucursales: 1,
        max_mesas: 50,
        max_productos: 500,
        max_usuarios: 25,
      },
      createdAt: iso(daysAgo(120)),
    },
  ];

  const planPrecios: PlanPrecio[] = [
    // Básico
    { id: 'pp-1', planId: planBasicoId, moneda: 'USD', monto: 19, activo: true },
    { id: 'pp-2', planId: planBasicoId, moneda: 'EUR', monto: 18, activo: true },
    { id: 'pp-3', planId: planBasicoId, moneda: 'MXN', monto: 380, activo: true },
    { id: 'pp-4', planId: planBasicoId, moneda: 'CUP', monto: 4560, activo: true },
    // Profesional
    { id: 'pp-5', planId: planProId, moneda: 'USD', monto: 49, activo: true },
    { id: 'pp-6', planId: planProId, moneda: 'EUR', monto: 45, activo: true },
    { id: 'pp-7', planId: planProId, moneda: 'MXN', monto: 980, activo: true },
    { id: 'pp-8', planId: planProId, moneda: 'CUP', monto: 11760, activo: true },
    // Premium
    { id: 'pp-9', planId: planPremiumId, moneda: 'USD', monto: 99, activo: true },
    { id: 'pp-10', planId: planPremiumId, moneda: 'EUR', monto: 90, activo: true },
    { id: 'pp-11', planId: planPremiumId, moneda: 'MXN', monto: 1980, activo: true },
    { id: 'pp-12', planId: planPremiumId, moneda: 'CUP', monto: 23760, activo: true },
    // Lifetime
    { id: 'pp-13', planId: planLifetimeId, moneda: 'USD', monto: 499, activo: true },
    { id: 'pp-14', planId: planLifetimeId, moneda: 'EUR', monto: 450, activo: true },
    { id: 'pp-15', planId: planLifetimeId, moneda: 'MXN', monto: 9980, activo: true },
    { id: 'pp-16', planId: planLifetimeId, moneda: 'CUP', monto: 119760, activo: true },
  ];

  // Negocio Demo
  const negDemoId = 'neg-demo-1';
  const negBistroId = 'neg-bistro-2';
  const negBarraId = 'neg-barra-3';

  const negocios: Negocio[] = [
    {
      id: negDemoId,
      nombre: 'Cafetería Demo',
      tipoNegocio: 'cafeteria',
      moneda: 'USD',
      impuestoPct: 10,
      propinaSugeridaPct: 10,
      impresionHabilitada: true,
      requiereTurnoAbierto: true,
      configJson: { acento: '#0f766e', impresoraTicketFooter: '¡Gracias por visitarnos! Wifi: CafeDemo2026' },
      onboardingCompletado: true,
      origenRegistro: 'manual',
      creadoPorAdmin: true,
      createdAt: iso(daysAgo(14)),
    },
    {
      id: negBistroId,
      nombre: 'Bistró Norte',
      tipoNegocio: 'restaurante',
      moneda: 'EUR',
      impuestoPct: 10,
      propinaSugeridaPct: 12,
      impresionHabilitada: true,
      requiereTurnoAbierto: true,
      configJson: { acento: '#1d4ed8' },
      onboardingCompletado: true,
      origenRegistro: 'auto_registro',
      creadoPorAdmin: false,
      createdAt: iso(daysAgo(45)),
    },
    {
      id: negBarraId,
      nombre: 'Barra Sur',
      tipoNegocio: 'bar',
      moneda: 'MXN',
      impuestoPct: 16,
      propinaSugeridaPct: 10,
      impresionHabilitada: true,
      requiereTurnoAbierto: true,
      configJson: { acento: '#b45309' },
      onboardingCompletado: true,
      origenRegistro: 'auto_registro',
      creadoPorAdmin: false,
      createdAt: iso(daysAgo(6)),
    },
  ];

  const sucDemoId = 'suc-demo-1';
  const sucBistroId = 'suc-bistro-1';
  const sucBarraId = 'suc-barra-1';

  const sucursales: Sucursal[] = [
    {
      id: sucDemoId,
      negocioId: negDemoId,
      nombre: 'Principal',
      direccion: 'Calle Central 124, Col. Centro',
      telefono: '+1 555-0142',
      activa: true,
      createdAt: iso(daysAgo(14)),
    },
    {
      id: sucBistroId,
      negocioId: negBistroId,
      nombre: 'Sede Salamanca',
      direccion: 'Paseo de la Castellana 48',
      telefono: '+34 910-555-019',
      activa: true,
      createdAt: iso(daysAgo(45)),
    },
    {
      id: sucBarraId,
      negocioId: negBarraId,
      nombre: 'Terraza Roma',
      direccion: 'Av. Álvaro Obregón 210',
      telefono: '+52 55-5555-0188',
      activa: true,
      createdAt: iso(daysAgo(6)),
    },
  ];

  const uAdminId = 'usr-demo-admin';
  const uCajeroId = 'usr-demo-cajero';
  const uMeseroId = 'usr-demo-mesero';
  const uCocinaId = 'usr-demo-cocina';

  const usuarios: Usuario[] = [
    {
      id: uAdminId,
      negocioId: negDemoId,
      email: 'demo@cafetería.com',
      passwordHash: demoPass,
      nombre: 'Ana Morales',
      rol: 'admin',
      activo: true,
      createdAt: iso(daysAgo(14)),
    },
    {
      id: uCajeroId,
      negocioId: negDemoId,
      email: 'cajero@cafeteria.com',
      passwordHash: demoPass,
      nombre: 'Carlos Vega',
      rol: 'cajero',
      activo: true,
      createdAt: iso(daysAgo(12)),
    },
    {
      id: uMeseroId,
      negocioId: negDemoId,
      email: 'mesero@cafeteria.com',
      passwordHash: demoPass,
      nombre: 'Lucía Méndez',
      rol: 'mesero',
      activo: true,
      createdAt: iso(daysAgo(12)),
    },
    {
      id: uCocinaId,
      negocioId: negDemoId,
      email: 'cocina@cafeteria.com',
      passwordHash: demoPass,
      nombre: 'Mateo Ruiz',
      rol: 'cocina',
      activo: true,
      createdAt: iso(daysAgo(12)),
    },
    {
      id: 'usr-bistro-admin',
      negocioId: negBistroId,
      email: 'admin@bistronorte.es',
      passwordHash: demoPass,
      nombre: 'Elena Navarro',
      rol: 'admin',
      activo: true,
      createdAt: iso(daysAgo(45)),
    },
    {
      id: 'usr-barra-admin',
      negocioId: negBarraId,
      email: 'admin@barrasur.mx',
      passwordHash: demoPass,
      nombre: 'Diego Salas',
      rol: 'admin',
      activo: true,
      createdAt: iso(daysAgo(6)),
    },
  ];

  const usuarioSucursales: UsuarioSucursal[] = [
    { usuarioId: uAdminId, sucursalId: sucDemoId },
    { usuarioId: uCajeroId, sucursalId: sucDemoId },
    { usuarioId: uMeseroId, sucursalId: sucDemoId },
    { usuarioId: uCocinaId, sucursalId: sucDemoId },
    { usuarioId: 'usr-bistro-admin', sucursalId: sucBistroId },
    { usuarioId: 'usr-barra-admin', sucursalId: sucBarraId },
  ];

  const mesas: Mesa[] = [
    { id: 'mesa-1', sucursalId: sucDemoId, numero: '1', zona: 'Salón', capacidad: 2, qrToken: 'demo-mesa-1', activa: true },
    { id: 'mesa-2', sucursalId: sucDemoId, numero: '2', zona: 'Salón', capacidad: 4, qrToken: 'demo-mesa-2', activa: true },
    { id: 'mesa-3', sucursalId: sucDemoId, numero: '3', zona: 'Salón', capacidad: 4, qrToken: 'demo-mesa-3', activa: true },
    { id: 'mesa-4', sucursalId: sucDemoId, numero: '4', zona: 'Salón', capacidad: 6, qrToken: 'demo-mesa-4', activa: true },
    { id: 'mesa-5', sucursalId: sucDemoId, numero: '5', zona: 'Terraza', capacidad: 2, qrToken: 'demo-mesa-5', activa: true },
    { id: 'mesa-6', sucursalId: sucDemoId, numero: '6', zona: 'Terraza', capacidad: 4, qrToken: 'demo-mesa-6', activa: true },
  ];

  const categorias: Categoria[] = [
    { id: 'cat-cafes', negocioId: negDemoId, nombre: 'Cafés', orden: 1, activa: true, estacion: 'barra' },
    { id: 'cat-frias', negocioId: negDemoId, nombre: 'Bebidas frías', orden: 2, activa: true, estacion: 'barra' },
    { id: 'cat-postres', negocioId: negDemoId, nombre: 'Postres', orden: 3, activa: true, estacion: 'cocina' },
  ];

  const productos: Producto[] = [
    {
      id: 'prod-cappuccino',
      negocioId: negDemoId,
      categoriaId: 'cat-cafes',
      nombre: 'Cappuccino Artesanal',
      descripcion: 'Doble shot de espresso de origen con microespuma aterciopelada.',
      precio: 4.5,
      imagenUrl: '/src/assets/images/cafe_cappuccino_latte_1797985526585.jpg',
      disponible: true,
      controlaStock: false,
      stockActual: 0,
      stockMinimo: 0,
      unidad: 'taza',
      createdAt: iso(daysAgo(14)),
    },
    {
      id: 'prod-americano',
      negocioId: negDemoId,
      categoriaId: 'cat-cafes',
      nombre: 'Americano Doble',
      descripcion: 'Espresso doble de tueste medio con agua filtrada a 92°C.',
      precio: 3.25,
      imagenUrl: '/src/assets/images/cafe_americano_shot_1797985527100.jpg',
      disponible: true,
      controlaStock: false,
      stockActual: 0,
      stockMinimo: 0,
      unidad: 'taza',
      createdAt: iso(daysAgo(14)),
    },
    {
      id: 'prod-iced-latte',
      negocioId: negDemoId,
      categoriaId: 'cat-frias',
      nombre: 'Iced Caramel Latte',
      descripcion: 'Espresso frío sobre leche cremosa, hielo cristalino y caramelo salado.',
      precio: 5.25,
      imagenUrl: '/src/assets/images/bebida_iced_latte_1797985528186.jpg',
      disponible: true,
      controlaStock: false,
      stockActual: 0,
      stockMinimo: 0,
      unidad: 'vaso',
      createdAt: iso(daysAgo(14)),
    },
    {
      id: 'prod-matcha',
      negocioId: negDemoId,
      categoriaId: 'cat-frias',
      nombre: 'Matcha Oat Frío',
      descripcion: 'Té matcha ceremonial batido a mano sobre bebida de avena y hielo.',
      precio: 5.75,
      imagenUrl: '/src/assets/images/bebida_matcha_frio_1797985527403.jpg',
      disponible: true,
      controlaStock: true,
      stockActual: 24,
      stockMinimo: 6,
      unidad: 'porción',
      createdAt: iso(daysAgo(14)),
    },
    {
      id: 'prod-croissant',
      negocioId: negDemoId,
      categoriaId: 'cat-postres',
      nombre: 'Croissant de Almendras',
      descripcion: 'Hojaldre de mantequilla francesa relleno de crema de almendra tostada.',
      precio: 4.0,
      imagenUrl: '/src/assets/images/postre_croissant_almendra_1797985528279.jpg',
      disponible: true,
      controlaStock: true,
      stockActual: 4, // intentionally below stockMinimo to show alert in Inventory!
      stockMinimo: 5,
      unidad: 'unidad',
      createdAt: iso(daysAgo(14)),
    },
    {
      id: 'prod-cheesecake',
      negocioId: negDemoId,
      categoriaId: 'cat-postres',
      nombre: 'Cheesecake Vasca',
      descripcion: 'Rebanada de tarta de queso cremosa horneada a alta temperatura.',
      precio: 6.5,
      imagenUrl: '/src/assets/images/postre_cheesecake_vasca_1797985528062.jpg',
      disponible: true,
      controlaStock: true,
      stockActual: 10,
      stockMinimo: 3,
      unidad: 'rebanada',
      createdAt: iso(daysAgo(14)),
    },
  ];

  const modificadores: Modificador[] = [
    {
      id: 'mod-leche-cap',
      productoId: 'prod-cappuccino',
      nombre: 'Tipo de leche',
      tipo: 'single',
      requerido: true,
      opciones: [
        { nombre: 'Entera', precio_extra: 0 },
        { nombre: 'Avena', precio_extra: 0.75 },
        { nombre: 'Almendra', precio_extra: 0.75 },
        { nombre: 'Deslactosada', precio_extra: 0.25 },
      ],
    },
    {
      id: 'mod-extra-cap',
      productoId: 'prod-cappuccino',
      nombre: 'Extras',
      tipo: 'multi',
      requerido: false,
      opciones: [
        { nombre: 'Shot extra espresso', precio_extra: 1.25 },
        { nombre: 'Jarabe vainilla', precio_extra: 0.5 },
        { nombre: 'Canela', precio_extra: 0 },
      ],
    },
    {
      id: 'mod-tam-ame',
      productoId: 'prod-americano',
      nombre: 'Tamaño',
      tipo: 'single',
      requerido: true,
      opciones: [
        { nombre: '8 oz', precio_extra: 0 },
        { nombre: '12 oz', precio_extra: 0.75 },
        { nombre: '16 oz', precio_extra: 1.25 },
      ],
    },
    {
      id: 'mod-leche-iced',
      productoId: 'prod-iced-latte',
      nombre: 'Tipo de leche',
      tipo: 'single',
      requerido: true,
      opciones: [
        { nombre: 'Entera', precio_extra: 0 },
        { nombre: 'Avena', precio_extra: 0.75 },
        { nombre: 'Coco', precio_extra: 0.75 },
      ],
    },
    {
      id: 'mod-dulce-matcha',
      productoId: 'prod-matcha',
      nombre: 'Nivel de dulzor',
      tipo: 'single',
      requerido: false,
      opciones: [
        { nombre: 'Sin azúcar', precio_extra: 0 },
        { nombre: 'Bajo (50%)', precio_extra: 0 },
        { nombre: 'Normal', precio_extra: 0 },
      ],
    },
    {
      id: 'mod-cal-croissant',
      productoId: 'prod-croissant',
      nombre: 'Servicio',
      tipo: 'single',
      requerido: false,
      opciones: [
        { nombre: 'Tibio', precio_extra: 0 },
        { nombre: 'Ambiente', precio_extra: 0 },
      ],
    },
  ];

  const impresoras: Impresora[] = [
    {
      id: 'imp-cocina-1',
      sucursalId: sucDemoId,
      nombre: 'Cocina Térmica 80mm',
      tipo: 'red',
      direccion: '192.168.1.50:9100',
      estacion: 'cocina',
      activa: true,
    },
    {
      id: 'imp-barra-1',
      sucursalId: sucDemoId,
      nombre: 'Barra Espresso 58mm',
      tipo: 'bluetooth',
      direccion: 'BT:CF-BARRA-01',
      estacion: 'barra',
      activa: true,
    },
  ];

  const turnoId = 'turno-demo-1';
  const turnosCaja: TurnoCaja[] = [
    {
      id: turnoId,
      sucursalId: sucDemoId,
      usuarioId: uAdminId,
      estado: 'abierta',
      montoInicial: 150,
      abiertoAt: iso(daysAgo(0, 5)),
    },
  ];

  // Sample Orders: 2 active + 3 paid today so cashier, waiter, kitchen & charts are lively
  const pedidos: Pedido[] = [
    {
      id: 'ped-paid-1',
      sucursalId: sucDemoId,
      mesaId: 'mesa-1',
      meseroId: uMeseroId,
      origen: 'mesero',
      estado: 'pagado',
      subtotal: 13.0,
      impuesto: 1.3,
      propina: 1.3,
      total: 15.6,
      syncId: 'seed-ped-1',
      createdAt: iso(daysAgo(0, 3)),
      updatedAt: iso(daysAgo(0, 2)),
    },
    {
      id: 'ped-paid-2',
      sucursalId: sucDemoId,
      mesaId: 'mesa-3',
      meseroId: uMeseroId,
      origen: 'qr_cliente',
      estado: 'pagado',
      subtotal: 17.5,
      impuesto: 1.75,
      propina: 1.75,
      total: 21.0,
      syncId: 'seed-ped-2',
      createdAt: iso(daysAgo(0, 2)),
      updatedAt: iso(daysAgo(0, 1)),
    },
    {
      id: 'ped-paid-3',
      sucursalId: sucDemoId,
      mesaId: 'mesa-5',
      meseroId: uMeseroId,
      origen: 'mesero',
      estado: 'pagado',
      subtotal: 9.75,
      impuesto: 0.98,
      propina: 0,
      total: 10.73,
      syncId: 'seed-ped-3',
      createdAt: iso(daysAgo(0, 1)),
      updatedAt: iso(daysAgo(0, 1)),
    },
    {
      id: 'ped-active-1',
      sucursalId: sucDemoId,
      mesaId: 'mesa-2',
      meseroId: uMeseroId,
      origen: 'mesero',
      estado: 'por_cobrar',
      subtotal: 16.0,
      impuesto: 1.6,
      propina: 1.6,
      total: 19.2,
      syncId: 'seed-ped-4',
      createdAt: iso(new Date(now.getTime() - 28 * 60000)),
      updatedAt: iso(new Date(now.getTime() - 8 * 60000)),
    },
    {
      id: 'ped-active-2',
      sucursalId: sucDemoId,
      mesaId: 'mesa-4',
      meseroId: null,
      origen: 'qr_cliente',
      estado: 'enviado',
      subtotal: 14.5,
      impuesto: 1.45,
      propina: 1.45,
      total: 17.4,
      syncId: 'seed-ped-5',
      createdAt: iso(new Date(now.getTime() - 7 * 60000)),
      updatedAt: iso(new Date(now.getTime() - 7 * 60000)),
    },
  ];

  const pedidoItems: PedidoItem[] = [
    {
      id: 'pi-1',
      pedidoId: 'ped-paid-1',
      productoId: 'prod-cappuccino',
      nombreSnapshot: 'Cappuccino Artesanal',
      precioSnapshot: 4.5,
      cantidad: 2,
      modificadoresJson: [{ modificadorId: 'mod-leche-cap', modificadorNombre: 'Tipo de leche', opcionNombre: 'Entera', precioExtra: 0 }],
      estadoItem: 'listo',
      enviadoCocina: true,
      syncId: 'seed-pi-1',
    },
    {
      id: 'pi-2',
      pedidoId: 'ped-paid-1',
      productoId: 'prod-croissant',
      nombreSnapshot: 'Croissant de Almendras',
      precioSnapshot: 4.0,
      cantidad: 1,
      modificadoresJson: [{ modificadorId: 'mod-cal-croissant', modificadorNombre: 'Servicio', opcionNombre: 'Tibio', precioExtra: 0 }],
      estadoItem: 'listo',
      enviadoCocina: true,
      syncId: 'seed-pi-2',
    },
    {
      id: 'pi-3',
      pedidoId: 'ped-paid-2',
      productoId: 'prod-cheesecake',
      nombreSnapshot: 'Cheesecake Vasca',
      precioSnapshot: 6.5,
      cantidad: 1,
      modificadoresJson: [],
      estadoItem: 'listo',
      enviadoCocina: true,
      syncId: 'seed-pi-3',
    },
    {
      id: 'pi-4',
      pedidoId: 'ped-paid-2',
      productoId: 'prod-matcha',
      nombreSnapshot: 'Matcha Oat Frío',
      precioSnapshot: 5.75,
      cantidad: 2,
      modificadoresJson: [{ modificadorId: 'mod-dulce-matcha', modificadorNombre: 'Nivel de dulzor', opcionNombre: 'Bajo (50%)', precioExtra: 0 }],
      estadoItem: 'listo',
      enviadoCocina: true,
      syncId: 'seed-pi-4',
    },
    {
      id: 'pi-5',
      pedidoId: 'ped-paid-3',
      productoId: 'prod-americano',
      nombreSnapshot: 'Americano Doble',
      precioSnapshot: 3.25,
      cantidad: 3,
      modificadoresJson: [],
      estadoItem: 'listo',
      enviadoCocina: true,
      syncId: 'seed-pi-5',
    },
    {
      id: 'pi-6',
      pedidoId: 'ped-active-1',
      productoId: 'prod-iced-latte',
      nombreSnapshot: 'Iced Caramel Latte',
      precioSnapshot: 5.25,
      cantidad: 1,
      modificadoresJson: [{ modificadorId: 'mod-leche-iced', modificadorNombre: 'Tipo de leche', opcionNombre: 'Avena', precioExtra: 0.75 }],
      notas: 'Poco hielo',
      estadoItem: 'listo',
      enviadoCocina: true,
      syncId: 'seed-pi-6',
    },
    {
      id: 'pi-7',
      pedidoId: 'ped-active-1',
      productoId: 'prod-cheesecake',
      nombreSnapshot: 'Cheesecake Vasca',
      precioSnapshot: 6.5,
      cantidad: 1,
      modificadoresJson: [],
      estadoItem: 'listo',
      enviadoCocina: true,
      syncId: 'seed-pi-7',
    },
    {
      id: 'pi-8',
      pedidoId: 'ped-active-1',
      productoId: 'prod-americano',
      nombreSnapshot: 'Americano Doble',
      precioSnapshot: 3.25,
      cantidad: 1,
      modificadoresJson: [],
      estadoItem: 'listo',
      enviadoCocina: true,
      syncId: 'seed-pi-8',
    },
    {
      id: 'pi-9',
      pedidoId: 'ped-active-2',
      productoId: 'prod-cappuccino',
      nombreSnapshot: 'Cappuccino Artesanal',
      precioSnapshot: 4.5,
      cantidad: 1,
      modificadoresJson: [{ modificadorId: 'mod-leche-cap', modificadorNombre: 'Tipo de leche', opcionNombre: 'Avena', precioExtra: 0.75 }],
      notas: 'Extra caliente',
      estadoItem: 'preparando',
      enviadoCocina: true,
      syncId: 'seed-pi-9',
    },
    {
      id: 'pi-10',
      pedidoId: 'ped-active-2',
      productoId: 'prod-croissant',
      nombreSnapshot: 'Croissant de Almendras',
      precioSnapshot: 4.0,
      cantidad: 1,
      modificadoresJson: [{ modificadorId: 'mod-cal-croissant', modificadorNombre: 'Servicio', opcionNombre: 'Tibio', precioExtra: 0 }],
      estadoItem: 'enviado',
      enviadoCocina: true,
      syncId: 'seed-pi-10',
    },
    {
      id: 'pi-11',
      pedidoId: 'ped-active-2',
      productoId: 'prod-iced-latte',
      nombreSnapshot: 'Iced Caramel Latte',
      precioSnapshot: 5.25,
      cantidad: 1,
      modificadoresJson: [],
      estadoItem: 'enviado',
      enviadoCocina: true,
      syncId: 'seed-pi-11',
    },
  ];

  // Wait, recompute exact subtotal for active orders so items match total cleanly
  const recompute = (ped: Pedido) => {
    const items = pedidoItems.filter((i) => i.pedidoId === ped.id);
    const sub = items.reduce((s, i) => {
      const modSum = (i.modificadoresJson || []).reduce((m, o) => m + Number(o.precioExtra || 0), 0);
      return s + (Number(i.precioSnapshot) + modSum) * Number(i.cantidad);
    }, 0);
    ped.subtotal = Math.round(sub * 100) / 100;
    ped.impuesto = Math.round(sub * 0.1 * 100) / 100;
    ped.propina = ped.id === 'ped-paid-3' ? 0 : Math.round(sub * 0.1 * 100) / 100;
    ped.total = Math.round((ped.subtotal + ped.impuesto + ped.propina) * 100) / 100;
  };
  pedidos.forEach(recompute);

  const pagos: Pago[] = [
    {
      id: 'pago-1',
      pedidoId: 'ped-paid-1',
      monto: pedidos[0].total,
      metodo: 'efectivo',
      recibido: 20,
      cambio: Math.round((20 - pedidos[0].total) * 100) / 100,
      usuarioId: uCajeroId,
      syncId: 'seed-pago-1',
      createdAt: iso(daysAgo(0, 2)),
    },
    {
      id: 'pago-2',
      pedidoId: 'ped-paid-2',
      monto: pedidos[1].total,
      metodo: 'tarjeta',
      usuarioId: uCajeroId,
      syncId: 'seed-pago-2',
      createdAt: iso(daysAgo(0, 1)),
    },
    {
      id: 'pago-3',
      pedidoId: 'ped-paid-3',
      monto: pedidos[2].total,
      metodo: 'transferencia',
      usuarioId: uCajeroId,
      syncId: 'seed-pago-3',
      createdAt: iso(daysAgo(0, 1)),
    },
  ];

  const cajaMovimientos: CajaMovimiento[] = [
    {
      id: 'cm-1',
      turnoId,
      tipo: 'venta_efectivo',
      monto: pedidos[0].total,
      referencia: 'Pedido #ped-paid-1',
      usuarioId: uCajeroId,
      pagoId: 'pago-1',
      createdAt: iso(daysAgo(0, 2)),
    },
  ];

  const inventarioMovimientos: InventarioMovimiento[] = [
    {
      id: 'im-1',
      sucursalId: sucDemoId,
      productoId: 'prod-croissant',
      tipo: 'venta',
      cantidad: -1,
      pedidoId: 'ped-paid-1',
      usuarioId: uCajeroId,
      motivo: 'Venta confirmada',
      syncId: 'seed-im-1',
      createdAt: iso(daysAgo(0, 2)),
    },
    {
      id: 'im-2',
      sucursalId: sucDemoId,
      productoId: 'prod-matcha',
      tipo: 'venta',
      cantidad: -2,
      pedidoId: 'ped-paid-2',
      usuarioId: uCajeroId,
      motivo: 'Venta confirmada',
      syncId: 'seed-im-2',
      createdAt: iso(daysAgo(0, 1)),
    },
    {
      id: 'im-3',
      sucursalId: sucDemoId,
      productoId: 'prod-cheesecake',
      tipo: 'compra',
      cantidad: 12,
      usuarioId: uAdminId,
      motivo: 'Reposición matutina',
      syncId: 'seed-im-3',
      createdAt: iso(daysAgo(1)),
    },
  ];

  // Suscripciones
  const subDemo: Suscripcion = {
    id: 'sub-demo-1',
    negocioId: negDemoId,
    planId: planProId,
    estado: 'activa',
    metodoPago: 'transferencia',
    esTrial: true,
    trialFinalizaAt: iso(daysAhead(14)),
    periodoInicio: iso(now),
    periodoFin: iso(daysAhead(14)),
    autoRenovar: false,
    montoPagado: 0,
    moneda: 'USD',
    createdAt: iso(daysAgo(14)),
    updatedAt: iso(now),
  };

  const subBistro: Suscripcion = {
    id: 'sub-bistro-2',
    negocioId: negBistroId,
    planId: planPremiumId,
    estado: 'activa',
    metodoPago: 'paypal',
    esTrial: false,
    periodoInicio: iso(daysAgo(25)),
    periodoFin: iso(daysAhead(5)),
    autoRenovar: false,
    paypalOrderId: 'PAYPAL-ORD-BISTRO-01',
    montoPagado: 90,
    moneda: 'EUR',
    createdAt: iso(daysAgo(45)),
    updatedAt: iso(daysAgo(25)),
  };

  const subBarra: Suscripcion = {
    id: 'sub-barra-3',
    negocioId: negBarraId,
    planId: planProId,
    estado: 'pendiente_pago',
    metodoPago: 'transferencia',
    esTrial: false,
    autoRenovar: false,
    montoPagado: 980,
    moneda: 'MXN',
    createdAt: iso(daysAgo(6)),
    updatedAt: iso(daysAgo(2)),
  };

  const pagosSuscripcion: PagoSuscripcion[] = [
    {
      id: 'ps-1',
      suscripcionId: subBistro.id,
      negocioId: negBistroId,
      monto: 90,
      moneda: 'EUR',
      metodo: 'paypal',
      estado: 'aprobado',
      referenciaExterna: 'CAP-8842109B',
      numeroFactura: `${now.getFullYear()}-0001`,
      aprobadoAt: iso(daysAgo(25)),
      createdAt: iso(daysAgo(25)),
    },
    {
      id: 'ps-2',
      suscripcionId: subBistro.id,
      negocioId: negBistroId,
      monto: 90,
      moneda: 'EUR',
      metodo: 'paypal',
      estado: 'aprobado',
      referenciaExterna: 'CAP-7719342A',
      numeroFactura: `${now.getFullYear()}-0002`,
      aprobadoAt: iso(daysAgo(55)),
      createdAt: iso(daysAgo(55)),
    },
  ];

  const solicitudesSuscripcion: SolicitudSuscripcion[] = [
    {
      id: 'sol-barra-1',
      negocioId: negBarraId,
      planId: planProId,
      metodo: 'transferencia',
      estado: 'pendiente',
      notas: 'Transferencia SPEI ref #992841 por $980 MXN',
      comprobanteUrl: '/icon.svg',
      createdAt: iso(daysAgo(1)),
    },
  ];

  const contadoresFactura: ContadorFactura[] = [
    {
      id: 'cf-current',
      anio: now.getFullYear(),
      ultimo: 2,
      updatedAt: iso(daysAgo(25)),
    },
  ];

  return {
    plataformaAdmins: [superAdmin],
    negocios,
    sucursales,
    usuarios,
    usuarioSucursales,
    mesas,
    categorias,
    productos,
    modificadores,
    pedidos,
    pedidoItems,
    pagos,
    pagoDetalles: [],
    inventarioMovimientos,
    turnosCaja,
    cajaMovimientos,
    impresoras,
    syncLogs: [],
    auditorias: [],
    planes,
    planPrecios,
    suscripciones: [subDemo, subBistro, subBarra],
    pagosSuscripcion,
    solicitudesSuscripcion,
    webhookLogs: [],
    contadoresFactura,
    impersonacionLogs: [],
  };
}

let dbInstance: DatabaseSchema | null = null;

export function getDb(): DatabaseSchema {
  if (dbInstance) return dbInstance;
  try {
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, 'utf-8');
      dbInstance = JSON.parse(raw) as DatabaseSchema;
      return dbInstance;
    }
  } catch {
    // Re-seed below
  }
  dbInstance = createSeedDatabase();
  saveDb();
  return dbInstance;
}

export function saveDb(): void {
  if (!dbInstance) return;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${DB_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(dbInstance, null, 2), 'utf-8');
    fs.renameSync(tmp, DB_PATH);
  } catch (err) {
    console.error('Error guardando base de datos local:', err);
  }
}
