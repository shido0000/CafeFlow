import { PrismaClient, TipoPeriodo, TipoNegocio, RolUsuario, EstadoSuscripcion, MetodoPagoSuscripcion, EstadoCaja, EstacionImpresora, TipoImpresora } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const PLANES_SEED = [
  {
    codigo: 'basico',
    nombre: 'Básico',
    descripcion: 'Para cafeterías pequeñas y puestos con un solo punto de cobro.',
    precioBase: 19,
    monedaBase: 'USD',
    tipoPeriodo: TipoPeriodo.mensual,
    orden: 1,
    trialDias: 0,
    graciaDias: 5,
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
    precios: { USD: 19, EUR: 18, MXN: 380, CUP: 4560 },
  },
  {
    codigo: 'profesional',
    nombre: 'Profesional',
    descripcion: 'Operación completa con menú QR, cocina en vivo, offline-first e inventario.',
    precioBase: 49,
    monedaBase: 'USD',
    tipoPeriodo: TipoPeriodo.mensual,
    orden: 2,
    trialDias: 14,
    graciaDias: 7,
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
    precios: { USD: 49, EUR: 45, MXN: 980, CUP: 11760 },
  },
  {
    codigo: 'premium',
    nombre: 'Premium',
    descripcion: 'Para cadenas multi-sucursal, restaurantes y food courts de alto volumen.',
    precioBase: 99,
    monedaBase: 'USD',
    tipoPeriodo: TipoPeriodo.mensual,
    orden: 3,
    trialDias: 14,
    graciaDias: 7,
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
    precios: { USD: 99, EUR: 90, MXN: 1980, CUP: 23760 },
  },
  {
    codigo: 'lifetime',
    nombre: 'Lifetime',
    descripcion: 'Licencia de pago único con todas las herramientas de una sucursal.',
    precioBase: 499,
    monedaBase: 'USD',
    tipoPeriodo: TipoPeriodo.unico,
    orden: 4,
    trialDias: 0,
    graciaDias: 0,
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
    precios: { USD: 499, EUR: 450, MXN: 9980, CUP: 119760 },
  },
];

async function main() {
  const superPasswordHash = await bcrypt.hash('SuperAdmin123!', 10);
  await prisma.plataformaAdmin.upsert({
    where: { email: 'super@cafeflow.com' },
    update: {},
    create: {
      email: 'super@cafeflow.com',
      passwordHash: superPasswordHash,
      nombre: 'Super Admin CafeFlow',
      activo: true,
    },
  });

  const planMap: Record<string, string> = {};
  for (const p of PLANES_SEED) {
    const plan = await prisma.plan.upsert({
      where: { codigo: p.codigo },
      update: {
        nombre: p.nombre,
        descripcion: p.descripcion,
        precioBase: p.precioBase,
        tipoPeriodo: p.tipoPeriodo,
        orden: p.orden,
        trialDias: p.trialDias,
        graciaDias: p.graciaDias,
        featuresJson: p.featuresJson,
        limitesJson: p.limitesJson,
      },
      create: {
        codigo: p.codigo,
        nombre: p.nombre,
        descripcion: p.descripcion,
        precioBase: p.precioBase,
        monedaBase: p.monedaBase,
        tipoPeriodo: p.tipoPeriodo,
        orden: p.orden,
        trialDias: p.trialDias,
        graciaDias: p.graciaDias,
        featuresJson: p.featuresJson,
        limitesJson: p.limitesJson,
      },
    });
    planMap[p.codigo] = plan.id;

    for (const [moneda, monto] of Object.entries(p.precios)) {
      await prisma.planPrecio.upsert({
        where: { planId_moneda: { planId: plan.id, moneda } },
        update: { monto, activo: true },
        create: { planId: plan.id, moneda, monto, activo: true },
      });
    }
  }

  let negocio = await prisma.negocio.findFirst({ where: { nombre: 'Cafetería Demo' } });
  if (!negocio) {
    negocio = await prisma.negocio.create({
      data: {
        nombre: 'Cafetería Demo',
        tipoNegocio: TipoNegocio.cafeteria,
        moneda: 'USD',
        impuestoPct: 10,
        propinaSugeridaPct: 10,
        impresionHabilitada: true,
        requiereTurnoAbierto: true,
        onboardingCompletado: true,
        origenRegistro: 'manual',
        creadoPorAdmin: true,
        configJson: { acento: '#0f766e' },
      },
    });
  }

  let sucursal = await prisma.sucursal.findFirst({
    where: { negocioId: negocio.id, nombre: 'Principal' },
  });
  if (!sucursal) {
    sucursal = await prisma.sucursal.create({
      data: {
        negocioId: negocio.id,
        nombre: 'Principal',
        direccion: 'Calle Central 124',
        telefono: '+1 555-0142',
        activa: true,
      },
    });
  }

  const demoPasswordHash = await bcrypt.hash('Demo123!', 10);
  const admin = await prisma.usuario.upsert({
    where: { email: 'demo@cafetería.com' },
    update: {},
    create: {
      negocioId: negocio.id,
      email: 'demo@cafetería.com',
      passwordHash: demoPasswordHash,
      nombre: 'Ana Morales',
      rol: RolUsuario.admin,
      activo: true,
    },
  });

  await prisma.usuarioSucursal.upsert({
    where: { usuarioId_sucursalId: { usuarioId: admin.id, sucursalId: sucursal.id } },
    update: {},
    create: { usuarioId: admin.id, sucursalId: sucursal.id },
  });

  const existingMesas = await prisma.mesa.count({ where: { sucursalId: sucursal.id } });
  if (existingMesas === 0) {
    for (let i = 1; i <= 6; i++) {
      await prisma.mesa.create({
        data: {
          sucursalId: sucursal.id,
          numero: String(i),
          zona: i <= 4 ? 'Salón' : 'Terraza',
          capacidad: i <= 2 ? 2 : 4,
          activa: true,
        },
      });
    }
  }

  const categoriasNames = ['Cafés', 'Bebidas frías', 'Postres'];
  const catMap: Record<string, string> = {};
  for (let i = 0; i < categoriasNames.length; i++) {
    let cat = await prisma.categoria.findFirst({
      where: { negocioId: negocio.id, nombre: categoriasNames[i] },
    });
    if (!cat) {
      cat = await prisma.categoria.create({
        data: { negocioId: negocio.id, nombre: categoriasNames[i], orden: i + 1, activa: true },
      });
    }
    catMap[categoriasNames[i]] = cat.id;
  }

  const existingProds = await prisma.producto.count({ where: { negocioId: negocio.id } });
  if (existingProds === 0) {
    await prisma.producto.createMany({
      data: [
        { negocioId: negocio.id, categoriaId: catMap['Cafés'], nombre: 'Cappuccino Artesanal', descripcion: 'Doble shot con leche vaporizada.', precio: 4.5, disponible: true, controlaStock: false, stockActual: 0, stockMinimo: 0 },
        { negocioId: negocio.id, categoriaId: catMap['Cafés'], nombre: 'Americano Doble', descripcion: 'Espresso de origen diluido en agua caliente.', precio: 3.25, disponible: true, controlaStock: false, stockActual: 0, stockMinimo: 0 },
        { negocioId: negocio.id, categoriaId: catMap['Bebidas frías'], nombre: 'Iced Caramel Latte', descripcion: 'Espresso frío con caramelo y leche.', precio: 5.25, disponible: true, controlaStock: false, stockActual: 0, stockMinimo: 0 },
        { negocioId: negocio.id, categoriaId: catMap['Bebidas frías'], nombre: 'Matcha Oat Frío', descripcion: 'Matcha ceremonial con bebida de avena.', precio: 5.75, disponible: true, controlaStock: true, stockActual: 24, stockMinimo: 6, unidad: 'porcion' },
        { negocioId: negocio.id, categoriaId: catMap['Postres'], nombre: 'Croissant de Almendras', descripcion: 'Hojaldre de mantequilla con crema de almendras.', precio: 4.0, disponible: true, controlaStock: true, stockActual: 18, stockMinimo: 5, unidad: 'unidad' },
        { negocioId: negocio.id, categoriaId: catMap['Postres'], nombre: 'Cheesecake Vasca', descripcion: 'Tarta de queso horneada a alta temperatura.', precio: 6.5, disponible: true, controlaStock: true, stockActual: 10, stockMinimo: 3, unidad: 'rebanada' },
      ],
    });
  }

  const existingImpresora = await prisma.impresora.count({ where: { sucursalId: sucursal.id } });
  if (existingImpresora === 0) {
    await prisma.impresora.create({
      data: {
        sucursalId: sucursal.id,
        nombre: 'Cocina Térmica 80mm',
        tipo: TipoImpresora.red,
        direccion: '192.168.1.50:9100',
        estacion: EstacionImpresora.cocina,
        activa: true,
      },
    });
  }

  const existingSub = await prisma.suscripcion.findFirst({ where: { negocioId: negocio.id } });
  if (!existingSub) {
    const now = new Date();
    const fin = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
    await prisma.suscripcion.create({
      data: {
        negocioId: negocio.id,
        planId: planMap['profesional'],
        estado: EstadoSuscripcion.activa,
        metodoPago: MetodoPagoSuscripcion.transferencia,
        esTrial: true,
        trialFinalizaAt: fin,
        periodoInicio: now,
        periodoFin: fin,
        montoPagado: 0,
        moneda: 'USD',
      },
    });
  }

  const existingTurno = await prisma.turnoCaja.findFirst({
    where: { sucursalId: sucursal.id, estado: EstadoCaja.abierta },
  });
  if (!existingTurno) {
    await prisma.turnoCaja.create({
      data: {
        sucursalId: sucursal.id,
        usuarioId: admin.id,
        estado: EstadoCaja.abierta,
        montoInicial: 150,
      },
    });
  }

  console.log('Seed completado exitosamente.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
