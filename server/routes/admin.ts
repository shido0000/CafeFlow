import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { getDb, saveDb, uuid } from '../store.ts';
import {
  HttpError,
  assertLimite,
  contarRecurso,
  getSuscripcionActual,
  hydratePlan,
  resolverPrecio,
  calcularPeriodoFin,
  round2,
  validarDowngradeLimites,
} from '../helpers.ts';
import {
  requireAuth,
  requireSucursal,
  requireRoles,
  type AuthedRequest,
} from '../auth.ts';
import { createPaypalOrder, capturePaypalOrder, verifyPaypalWebhook } from '../paypal.ts';
import { buildInvoicePdfBuffer } from '../invoice.ts';

export function createAdminRouter(): Router {
  const router = Router();

  // ==========================================
  // ADMIN NEGOCIO CRUD
  // ==========================================
  router.get('/negocio', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const negocio = db.negocios.find((n) => n.id === req.user!.negocioId);
    res.json(negocio);
  });

  router.patch('/negocio', requireAuth, requireRoles(['admin', 'gerente']), (req: AuthedRequest, res, next) => {
    try {
      const db = getDb();
      const negocio = db.negocios.find((n) => n.id === req.user!.negocioId);
      if (!negocio) throw new HttpError(404, 'NEGOCIO_NO_ENCONTRADO', 'Negocio no encontrado.');
      const schema = z.object({
        nombre: z.string().min(2).optional(),
        tipoNegocio: z.enum(['cafeteria', 'restaurante', 'bar', 'foodcourt', 'otro']).optional(),
        moneda: z.string().min(3).max(3).optional(),
        impuestoPct: z.number().min(0).max(50).optional(),
        propinaSugeridaPct: z.number().min(0).max(50).optional(),
        impresionHabilitada: z.boolean().optional(),
        requiereTurnoAbierto: z.boolean().optional(),
        configJson: z.record(z.string(), z.unknown()).optional(),
      });
      const body = schema.parse(req.body);
      Object.assign(negocio, {
        ...body,
        configJson: body.configJson
          ? { ...negocio.configJson, ...body.configJson }
          : negocio.configJson,
      });
      saveDb();
      res.json(negocio);
    } catch (err) {
      next(err);
    }
  });

  // Sucursales
  router.get('/sucursales', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    res.json(db.sucursales.filter((s) => s.negocioId === req.user!.negocioId));
  });

  router.post('/sucursales', requireAuth, requireRoles(['admin']), (req: AuthedRequest, res, next) => {
    try {
      const db = getDb();
      assertLimite(db, req.user!.negocioId, 'max_sucursales');
      const schema = z.object({
        nombre: z.string().min(2),
        direccion: z.string().optional(),
        telefono: z.string().optional(),
      });
      const body = schema.parse(req.body);
      const suc = {
        id: `suc-${uuid().slice(0, 8)}`,
        negocioId: req.user!.negocioId,
        nombre: body.nombre,
        direccion: body.direccion || null,
        telefono: body.telefono || null,
        activa: true,
        createdAt: new Date().toISOString(),
      };
      db.sucursales.push(suc);
      db.usuarioSucursales.push({ usuarioId: req.user!.sub, sucursalId: suc.id });
      saveDb();
      res.status(201).json(suc);
    } catch (err) {
      next(err);
    }
  });

  // Mesas CRUD
  router.post('/mesas', requireAuth, requireSucursal, requireRoles(['admin', 'gerente']), (req: AuthedRequest, res, next) => {
    try {
      const db = getDb();
      assertLimite(db, req.user!.negocioId, 'max_mesas');
      const schema = z.object({
        numero: z.string().min(1),
        zona: z.string().optional(),
        capacidad: z.number().int().min(1).max(30).default(4),
      });
      const body = schema.parse(req.body);
      const dup = db.mesas.find((m) => m.sucursalId === req.sucursalId && m.numero === body.numero);
      if (dup) throw new HttpError(409, 'MESA_DUPLICADA', 'Ya existe una mesa con ese número.');
      const mesa = {
        id: `mesa-${uuid().slice(0, 8)}`,
        sucursalId: req.sucursalId!,
        numero: body.numero,
        zona: body.zona || 'Salón',
        capacidad: body.capacidad,
        qrToken: uuid(),
        activa: true,
      };
      db.mesas.push(mesa);
      saveDb();
      res.status(201).json(mesa);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/mesas/:id', requireAuth, requireSucursal, requireRoles(['admin', 'gerente']), (req: AuthedRequest, res) => {
    const db = getDb();
    db.mesas = db.mesas.filter((m) => !(m.id === req.params.id && m.sucursalId === req.sucursalId));
    saveDb();
    res.json({ ok: true });
  });

  // Categorías CRUD
  router.get('/categorias', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    res.json(
      db.categorias
        .filter((c) => c.negocioId === req.user!.negocioId)
        .sort((a, b) => a.orden - b.orden)
    );
  });

  router.post('/categorias', requireAuth, requireRoles(['admin', 'gerente']), (req: AuthedRequest, res, next) => {
    try {
      const db = getDb();
      const schema = z.object({
        nombre: z.string().min(2),
        orden: z.number().int().default(1),
        estacion: z.enum(['cocina', 'barra', 'caja', 'general']).default('cocina'),
      });
      const body = schema.parse(req.body);
      const cat = {
        id: `cat-${uuid().slice(0, 8)}`,
        negocioId: req.user!.negocioId,
        nombre: body.nombre,
        orden: body.orden,
        estacion: body.estacion,
        activa: true,
      };
      db.categorias.push(cat);
      saveDb();
      res.status(201).json(cat);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/categorias/:id', requireAuth, requireRoles(['admin', 'gerente']), (req: AuthedRequest, res) => {
    const db = getDb();
    db.categorias = db.categorias.filter((c) => !(c.id === req.params.id && c.negocioId === req.user!.negocioId));
    saveDb();
    res.json({ ok: true });
  });

  // Productos CRUD
  router.get('/productos', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const list = db.productos
      .filter((p) => p.negocioId === req.user!.negocioId)
      .map((p) => ({
        ...p,
        categoriaNombre: db.categorias.find((c) => c.id === p.categoriaId)?.nombre || 'General',
        modificadores: db.modificadores.filter((m) => m.productoId === p.id),
      }));
    res.json(list);
  });

  router.post('/productos', requireAuth, requireRoles(['admin', 'gerente']), (req: AuthedRequest, res, next) => {
    try {
      const db = getDb();
      assertLimite(db, req.user!.negocioId, 'max_productos');
      const schema = z.object({
        categoriaId: z.string().optional(),
        nombre: z.string().min(2),
        descripcion: z.string().optional(),
        precio: z.number().min(0),
        imagenUrl: z.string().optional(),
        disponible: z.boolean().default(true),
        controlaStock: z.boolean().default(false),
        stockActual: z.number().min(0).default(0),
        stockMinimo: z.number().min(0).default(0),
        unidad: z.string().default('unidad'),
      });
      const body = schema.parse(req.body);
      const prod = {
        id: `prod-${uuid().slice(0, 8)}`,
        negocioId: req.user!.negocioId,
        categoriaId: body.categoriaId || null,
        nombre: body.nombre,
        descripcion: body.descripcion || null,
        precio: round2(body.precio),
        imagenUrl: body.imagenUrl || null,
        disponible: body.disponible,
        controlaStock: body.controlaStock,
        stockActual: round2(body.stockActual),
        stockMinimo: round2(body.stockMinimo),
        unidad: body.unidad,
        createdAt: new Date().toISOString(),
      };
      db.productos.push(prod);
      saveDb();
      res.status(201).json(prod);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/productos/:id', requireAuth, requireRoles(['admin', 'gerente']), (req: AuthedRequest, res, next) => {
    try {
      const db = getDb();
      const prod = db.productos.find((p) => p.id === req.params.id && p.negocioId === req.user!.negocioId);
      if (!prod) throw new HttpError(404, 'PRODUCTO_NO_ENCONTRADO', 'Producto no encontrado.');
      const schema = z.object({
        nombre: z.string().min(2).optional(),
        descripcion: z.string().optional(),
        precio: z.number().min(0).optional(),
        disponible: z.boolean().optional(),
        controlaStock: z.boolean().optional(),
        stockActual: z.number().min(0).optional(),
        stockMinimo: z.number().min(0).optional(),
        categoriaId: z.string().optional(),
      });
      Object.assign(prod, schema.parse(req.body));
      saveDb();
      res.json(prod);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/productos/:id', requireAuth, requireRoles(['admin', 'gerente']), (req: AuthedRequest, res) => {
    const db = getDb();
    db.productos = db.productos.filter((p) => !(p.id === req.params.id && p.negocioId === req.user!.negocioId));
    db.modificadores = db.modificadores.filter((m) => m.productoId !== req.params.id);
    saveDb();
    res.json({ ok: true });
  });

  // Modificadores
  router.get('/modificadores', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const prodIds = new Set(db.productos.filter((p) => p.negocioId === req.user!.negocioId).map((p) => p.id));
    res.json(
      db.modificadores
        .filter((m) => prodIds.has(m.productoId))
        .map((m) => ({
          ...m,
          productoNombre: db.productos.find((p) => p.id === m.productoId)?.nombre || '',
        }))
    );
  });

  router.post('/modificadores', requireAuth, requireRoles(['admin', 'gerente']), (req: AuthedRequest, res, next) => {
    try {
      const db = getDb();
      const schema = z.object({
        productoId: z.string(),
        nombre: z.string().min(2),
        tipo: z.enum(['single', 'multi']),
        requerido: z.boolean().default(false),
        opciones: z.array(z.object({ nombre: z.string(), precio_extra: z.number().min(0) })).min(1),
      });
      const body = schema.parse(req.body);
      const mod = { id: `mod-${uuid().slice(0, 8)}`, ...body };
      db.modificadores.push(mod);
      saveDb();
      res.status(201).json(mod);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/modificadores/:id', requireAuth, requireRoles(['admin', 'gerente']), (req: AuthedRequest, res) => {
    const db = getDb();
    db.modificadores = db.modificadores.filter((m) => m.id !== req.params.id);
    saveDb();
    res.json({ ok: true });
  });

  // Usuarios CRUD
  router.get('/usuarios', requireAuth, requireRoles(['admin', 'gerente']), (req: AuthedRequest, res) => {
    const db = getDb();
    const list = db.usuarios
      .filter((u) => u.negocioId === req.user!.negocioId)
      .map(({ passwordHash: _ph, ...u }) => ({
        ...u,
        sucursalIds: db.usuarioSucursales.filter((us) => us.usuarioId === u.id).map((us) => us.sucursalId),
      }));
    res.json(list);
  });

  router.post('/usuarios', requireAuth, requireRoles(['admin']), (req: AuthedRequest, res, next) => {
    try {
      const db = getDb();
      assertLimite(db, req.user!.negocioId, 'max_usuarios');
      const schema = z.object({
        nombre: z.string().min(2),
        email: z.string().email(),
        password: z.string().min(6),
        rol: z.enum(['admin', 'gerente', 'cajero', 'mesero', 'cocina']),
        sucursalIds: z.array(z.string()).min(1),
      });
      const body = schema.parse(req.body);
      const exists = db.usuarios.find((u) => u.email.toLowerCase() === body.email.toLowerCase());
      if (exists) throw new HttpError(409, 'EMAIL_DUPLICADO', 'Este correo ya está registrado.');
      const user = {
        id: `usr-${uuid().slice(0, 8)}`,
        negocioId: req.user!.negocioId,
        email: body.email.toLowerCase(),
        passwordHash: bcrypt.hashSync(body.password, 10),
        nombre: body.nombre,
        rol: body.rol,
        activo: true,
        createdAt: new Date().toISOString(),
      };
      db.usuarios.push(user);
      for (const sid of body.sucursalIds) {
        db.usuarioSucursales.push({ usuarioId: user.id, sucursalId: sid });
      }
      saveDb();
      const { passwordHash: _ph, ...safe } = user;
      res.status(201).json({ ...safe, sucursalIds: body.sucursalIds });
    } catch (err) {
      next(err);
    }
  });

  // Impresoras CRUD
  router.get('/impresoras', requireAuth, requireSucursal, (req: AuthedRequest, res) => {
    const db = getDb();
    res.json(db.impresoras.filter((i) => i.sucursalId === req.sucursalId));
  });

  router.post('/impresoras', requireAuth, requireSucursal, requireRoles(['admin', 'gerente']), (req: AuthedRequest, res, next) => {
    try {
      const db = getDb();
      const schema = z.object({
        nombre: z.string().min(2),
        tipo: z.enum(['bluetooth', 'red']),
        direccion: z.string().min(2),
        estacion: z.enum(['cocina', 'barra', 'caja', 'general']),
      });
      const body = schema.parse(req.body);
      const imp = {
        id: `imp-${uuid().slice(0, 8)}`,
        sucursalId: req.sucursalId!,
        ...body,
        activa: true,
      };
      db.impresoras.push(imp);
      saveDb();
      res.status(201).json(imp);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/impresoras/:id', requireAuth, requireSucursal, requireRoles(['admin', 'gerente']), (req: AuthedRequest, res) => {
    const db = getDb();
    db.impresoras = db.impresoras.filter((i) => !(i.id === req.params.id && i.sucursalId === req.sucursalId));
    saveDb();
    res.json({ ok: true });
  });

  // Reportes ventas
  router.get('/reportes/ventas', requireAuth, requireSucursal, (req: AuthedRequest, res) => {
    const db = getDb();
    const pagados = db.pedidos.filter(
      (p) => p.sucursalId === req.sucursalId && p.estado === 'pagado'
    );
    const totalVentas = round2(pagados.reduce((s, p) => s + Number(p.total), 0));
    const totalPropinas = round2(pagados.reduce((s, p) => s + Number(p.propina), 0));
    const ticketPromedio = pagados.length > 0 ? round2(totalVentas / pagados.length) : 0;

    // Top productos
    const prodStats: Record<string, { nombre: string; cantidad: number; total: number }> = {};
    for (const ped of pagados) {
      const items = db.pedidoItems.filter((i) => i.pedidoId === ped.id);
      for (const it of items) {
        const key = it.productoId;
        prodStats[key] = prodStats[key] || { nombre: it.nombreSnapshot, cantidad: 0, total: 0 };
        prodStats[key].cantidad += Number(it.cantidad);
        prodStats[key].total = round2(prodStats[key].total + Number(it.precioSnapshot) * Number(it.cantidad));
      }
    }
    const topProductos = Object.values(prodStats).sort((a, b) => b.total - a.total).slice(0, 6);

    // Por método de pago
    const metodosMap: Record<string, number> = { efectivo: 0, tarjeta: 0, transferencia: 0 };
    for (const ped of pagados) {
      const pagos = db.pagos.filter((pg) => pg.pedidoId === ped.id);
      for (const pg of pagos) {
        if (pg.metodo === 'mixto') {
          db.pagoDetalles
            .filter((d) => d.pagoId === pg.id)
            .forEach((d) => {
              metodosMap[d.metodo] = round2((metodosMap[d.metodo] || 0) + Number(d.monto));
            });
        } else {
          metodosMap[pg.metodo] = round2((metodosMap[pg.metodo] || 0) + Number(pg.monto));
        }
      }
    }

    const porMetodo = Object.entries(metodosMap).map(([metodo, monto]) => ({ metodo, monto }));
    const ordenesPorCobrar = db.pedidos.filter(
      (p) => p.sucursalId === req.sucursalId && p.estado === 'por_cobrar'
    ).length;
    const bajoStock = db.productos.filter(
      (p) => p.negocioId === req.user!.negocioId && p.controlaStock && p.stockActual <= p.stockMinimo
    ).length;

    res.json({
      totalVentas,
      totalPropinas,
      ordenesPagadas: pagados.length,
      ticketPromedio,
      ordenesPorCobrar,
      bajoStock,
      topProductos,
      porMetodo,
      ventasPorHora: [
        { hora: '08:00', total: round2(totalVentas * 0.14) },
        { hora: '10:00', total: round2(totalVentas * 0.26) },
        { hora: '12:00', total: round2(totalVentas * 0.22) },
        { hora: '14:00', total: round2(totalVentas * 0.18) },
        { hora: '16:00', total: round2(totalVentas * 0.2) },
      ],
    });
  });

  // ==========================================
  // SUSCRIPCIÓN (NEGOCIO AUTENTICADO)
  // ==========================================
  router.get('/suscripcion/actual', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const sub = getSuscripcionActual(db, req.user!.negocioId);
    const uso = {
      max_sucursales: contarRecurso(db, req.user!.negocioId, 'max_sucursales'),
      max_mesas: contarRecurso(db, req.user!.negocioId, 'max_mesas'),
      max_productos: contarRecurso(db, req.user!.negocioId, 'max_productos'),
      max_usuarios: contarRecurso(db, req.user!.negocioId, 'max_usuarios'),
    };
    res.json({
      suscripcion: sub,
      uso,
      datosBancarios: {
        banco: process.env.PAGO_MANUAL_BANCO || 'Banco Demo Internacional',
        cuenta: process.env.PAGO_MANUAL_CUENTA || '0000-1234-5678-9012',
        titular: process.env.PAGO_MANUAL_TITULAR || 'CafeFlow SaaS S.A.',
        moneda: process.env.PAGO_MANUAL_MONEDA || 'USD',
      },
    });
  });

  router.get('/suscripcion/planes', requireAuth, (_req, res) => {
    const db = getDb();
    const planes = db.planes
      .filter((p) => p.activo && p.esPublico)
      .sort((a, b) => a.orden - b.orden)
      .map((p) => hydratePlan(db, p));
    res.json(planes);
  });

  router.post('/suscripcion/solicitar', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const db = getDb();
      const negocio = db.negocios.find((n) => n.id === req.user!.negocioId);
      if (!negocio) throw new HttpError(404, 'NEGOCIO_NO_ENCONTRADO', 'Negocio no encontrado.');
      const schema = z.object({
        planId: z.string(),
        metodo: z.enum(['transferencia', 'efectivo']),
        comprobanteUrl: z.string().optional(),
        notas: z.string().max(400).optional(),
      });
      const body = schema.parse(req.body);
      const precio = resolverPrecio(db, body.planId, negocio.moneda);
      if (!precio) {
        throw new HttpError(
          400,
          'PLAN_NO_DISPONIBLE_EN_MONEDA_LOCAL',
          `Este plan no tiene precio definido en ${negocio.moneda}.`
        );
      }

      const solicitud = {
        id: `sol-${uuid().slice(0, 8)}`,
        negocioId: negocio.id,
        planId: body.planId,
        metodo: body.metodo,
        estado: 'pendiente' as const,
        comprobanteUrl: body.comprobanteUrl || null,
        notas: body.notas || `Solicitud manual en ${precio.moneda} (${precio.monto})`,
        createdAt: new Date().toISOString(),
      };
      db.solicitudesSuscripcion.push(solicitud);
      saveDb();
      res.status(201).json(solicitud);
    } catch (err) {
      next(err);
    }
  });

  router.post('/suscripcion/cambiar', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const db = getDb();
      const schema = z.object({ planId: z.string() });
      const { planId } = schema.parse(req.body);
      const plan = db.planes.find((p) => p.id === planId && p.activo);
      if (!plan) throw new HttpError(404, 'PLAN_NO_ENCONTRADO', 'Plan no encontrado.');
      const excesos = validarDowngradeLimites(db, req.user!.negocioId, plan);
      if (Object.keys(excesos).length > 0) {
        throw new HttpError(
          409,
          'LIMITE_EXCEDIDO',
          'Tu uso actual supera los límites del plan seleccionado.',
          excesos
        );
      }
      res.json({ ok: true, plan: hydratePlan(db, plan) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/suscripcion/historial-pagos', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const pagos = db.pagosSuscripcion
      .filter((p) => p.negocioId === req.user!.negocioId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((p) => {
        const sub = db.suscripciones.find((s) => s.id === p.suscripcionId);
        const plan = sub ? db.planes.find((pl) => pl.id === sub.planId) : undefined;
        return { ...p, planNombre: plan?.nombre || 'CafeFlow' };
      });
    res.json(pagos);
  });

  router.get('/suscripcion/pagos/:id/invoice.pdf', requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const db = getDb();
      const pago = db.pagosSuscripcion.find(
        (p) => p.id === req.params.id && p.negocioId === req.user!.negocioId
      );
      if (!pago) throw new HttpError(404, 'PAGO_NO_ENCONTRADO', 'Pago no encontrado.');
      const { buffer, numeroFactura } = await buildInvoicePdfBuffer(db, pago.id);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="factura-${numeroFactura}.pdf"`);
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  });

  // PayPal Orders API
  router.post('/suscripcion/paypal/iniciar', requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const db = getDb();
      const schema = z.object({ planId: z.string(), moneda: z.string().min(3).max(3) });
      const { planId, moneda } = schema.parse(req.body);
      const plan = db.planes.find((p) => p.id === planId && p.activo);
      if (!plan) throw new HttpError(404, 'PLAN_NO_ENCONTRADO', 'Plan no encontrado.');
      const precio = resolverPrecio(db, planId, moneda);
      if (!precio) {
        throw new HttpError(400, 'MONEDA_NO_DISPONIBLE', `El plan no tiene precio en ${moneda}.`);
      }

      const subId = `sub-${uuid().slice(0, 8)}`;
      const origin = `${req.protocol}://${req.get('host')}`;
      const order = await createPaypalOrder({
        amount: precio.monto,
        currency: precio.moneda,
        referenceId: subId,
        description: `CafeFlow Plan ${plan.nombre}`,
        returnUrl: `${origin}/suscripcion/pago-paypal`,
        cancelUrl: `${origin}/suscripcion/planes`,
      });

      const sub = {
        id: subId,
        negocioId: req.user!.negocioId,
        planId: plan.id,
        estado: 'pendiente_pago' as const,
        metodoPago: 'paypal' as const,
        esTrial: false,
        autoRenovar: false,
        paypalOrderId: order.orderId,
        montoPagado: precio.monto,
        moneda: precio.moneda,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      db.suscripciones.push(sub);
      saveDb();
      res.json({ orderId: order.orderId, approvalUrl: order.approvalUrl, sandboxSimulated: order.sandboxSimulated, suscripcion: sub });
    } catch (err) {
      next(err);
    }
  });

  router.post('/suscripcion/paypal/capturar', requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const db = getDb();
      const schema = z.object({ orderId: z.string().min(1) });
      const { orderId } = schema.parse(req.body);
      const sub = db.suscripciones.find(
        (s) => s.paypalOrderId === orderId && s.negocioId === req.user!.negocioId
      );
      if (!sub) throw new HttpError(404, 'SUSCRIPCION_NO_ENCONTRADA', 'Orden PayPal no encontrada.');
      if (sub.estado === 'activa') {
        return res.json({ ok: true, idempotente: true, suscripcion: getSuscripcionActual(db, sub.negocioId) });
      }
      const capture = await capturePaypalOrder(orderId);
      if (capture.status !== 'COMPLETED') {
        throw new HttpError(400, 'PAYPAL_NO_COMPLETADO', 'El pago PayPal aún no fue completado.');
      }
      const plan = db.planes.find((p) => p.id === sub.planId)!;
      const inicio = new Date();
      const fin = calcularPeriodoFin(inicio, plan.tipoPeriodo);
      sub.estado = 'activa';
      sub.periodoInicio = inicio.toISOString();
      sub.periodoFin = fin ? fin.toISOString() : null;
      sub.updatedAt = inicio.toISOString();

      const pago = {
        id: `ps-${uuid().slice(0, 8)}`,
        suscripcionId: sub.id,
        negocioId: sub.negocioId,
        monto: Number(sub.montoPagado || plan.precioBase),
        moneda: sub.moneda,
        metodo: 'paypal' as const,
        estado: 'aprobado' as const,
        referenciaExterna: capture.captureId,
        aprobadoAt: inicio.toISOString(),
        createdAt: inicio.toISOString(),
      };
      db.pagosSuscripcion.push(pago);
      saveDb();

      res.json({ ok: true, suscripcion: getSuscripcionActual(db, sub.negocioId), pago });
    } catch (err) {
      next(err);
    }
  });

  // Webhook PayPal público
  router.post('/webhooks/paypal', async (req, res) => {
    const db = getDb();
    const verified = await verifyPaypalWebhook(req.headers, req.body);
    const evento = String(req.body?.event_type || 'UNKNOWN');
    const log = {
      id: uuid(),
      proveedor: 'paypal',
      evento,
      payload: req.body,
      procesado: false,
      error: verified ? null : 'Firma inválida',
      createdAt: new Date().toISOString(),
    };
    db.webhookLogs.push(log);

    if (verified && evento === 'PAYMENT.CAPTURE.COMPLETED') {
      const orderId = req.body?.resource?.supplementary_data?.related_ids?.order_id;
      if (orderId) {
        const sub = db.suscripciones.find((s) => s.paypalOrderId === orderId);
        if (sub && sub.estado !== 'activa') {
          const plan = db.planes.find((p) => p.id === sub.planId);
          const inicio = new Date();
          const fin = plan ? calcularPeriodoFin(inicio, plan.tipoPeriodo) : null;
          sub.estado = 'activa';
          sub.periodoInicio = inicio.toISOString();
          sub.periodoFin = fin ? fin.toISOString() : null;
          log.procesado = true;
        }
      }
    }
    saveDb();
    res.json({ received: true });
  });

  return router;
}
