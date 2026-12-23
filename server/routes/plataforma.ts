import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { getDb, saveDb, uuid } from '../store.ts';
import {
  HttpError,
  calcularPeriodoFin,
  getSuscripcionActual,
  hydratePlan,
  resolverPrecio,
  round2,
} from '../helpers.ts';
import {
  requireSuperAdmin,
  signSuperTokens,
  signImpersonationToken,
  verifySuperRefresh,
  type AuthedRequest,
} from '../auth.ts';
import { buildInvoicePdfBuffer } from '../invoice.ts';

export function createPlataformaRouter(): Router {
  const router = Router();

  // Super Admin Auth
  router.post('/admin-plataforma/auth/login', (req, res, next) => {
    try {
      const schema = z.object({ email: z.string().email(), password: z.string().min(1) });
      const { email, password } = schema.parse(req.body);
      const db = getDb();
      const admin = db.plataformaAdmins.find(
        (a) => a.email.toLowerCase() === email.toLowerCase() && a.activo
      );
      if (!admin || !bcrypt.compareSync(password, admin.passwordHash)) {
        throw new HttpError(401, 'CREDENCIALES_INVALIDAS', 'Correo o contraseña incorrectos.');
      }
      const tokens = signSuperTokens({ sub: admin.id, email: admin.email, nombre: admin.nombre });
      res.json({
        ...tokens,
        admin: { id: admin.id, email: admin.email, nombre: admin.nombre },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin-plataforma/auth/refresh', (req, res, next) => {
    try {
      const { refreshToken } = req.body || {};
      const decoded = verifySuperRefresh(String(refreshToken || ''));
      const tokens = signSuperTokens({ sub: decoded.sub, email: decoded.email, nombre: decoded.nombre });
      res.json(tokens);
    } catch {
      next(new HttpError(401, 'TOKEN_INVALIDO', 'Refresh token inválido.'));
    }
  });

  // Planes CRUD
  router.get('/admin-plataforma/planes', requireSuperAdmin, (_req, res) => {
    const db = getDb();
    res.json([...db.planes].sort((a, b) => a.orden - b.orden).map((p) => hydratePlan(db, p)));
  });

  router.post('/admin-plataforma/planes', requireSuperAdmin, (req, res, next) => {
    try {
      const db = getDb();
      const schema = z.object({
        codigo: z.string().min(2),
        nombre: z.string().min(2),
        descripcion: z.string().optional(),
        precioBase: z.number().min(0),
        tipoPeriodo: z.enum(['mensual', 'anual', 'unico']),
        trialDias: z.number().int().min(0).default(0),
        graciaDias: z.number().int().min(0).default(5),
        precios: z.record(z.string(), z.number().min(0)).optional(),
        featuresJson: z.record(z.string(), z.boolean()).optional(),
        limitesJson: z.record(z.string(), z.number().nullable()).optional(),
      });
      const body = schema.parse(req.body);
      const plan = {
        id: `plan-${uuid().slice(0, 8)}`,
        codigo: body.codigo,
        nombre: body.nombre,
        descripcion: body.descripcion || null,
        precioBase: body.precioBase,
        monedaBase: 'USD',
        tipoPeriodo: body.tipoPeriodo,
        orden: db.planes.length + 1,
        activo: true,
        esPublico: true,
        trialDias: body.trialDias,
        graciaDias: body.graciaDias,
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
          ...(body.featuresJson || {}),
        },
        limitesJson: {
          max_sucursales: 1,
          max_mesas: 20,
          max_productos: 100,
          max_usuarios: 10,
          ...(body.limitesJson || {}),
        },
        createdAt: new Date().toISOString(),
      };
      db.planes.push(plan);
      if (body.precios) {
        for (const [moneda, monto] of Object.entries(body.precios)) {
          db.planPrecios.push({ id: uuid(), planId: plan.id, moneda, monto, activo: true });
        }
      }
      saveDb();
      res.status(201).json(hydratePlan(db, plan));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin-plataforma/planes/:id', requireSuperAdmin, (req, res, next) => {
    try {
      const db = getDb();
      const plan = db.planes.find((p) => p.id === req.params.id);
      if (!plan) throw new HttpError(404, 'PLAN_NO_ENCONTRADO', 'Plan no encontrado.');
      const { precios, ...rest } = req.body || {};
      Object.assign(plan, rest);
      if (precios && typeof precios === 'object') {
        for (const [moneda, monto] of Object.entries(precios)) {
          const existing = db.planPrecios.find((pp) => pp.planId === plan.id && pp.moneda === moneda);
          if (existing) existing.monto = Number(monto);
          else db.planPrecios.push({ id: uuid(), planId: plan.id, moneda, monto: Number(monto), activo: true });
        }
      }
      saveDb();
      res.json(hydratePlan(db, plan));
    } catch (err) {
      next(err);
    }
  });

  // Negocios
  router.get('/admin-plataforma/negocios', requireSuperAdmin, (_req, res) => {
    const db = getDb();
    const list = db.negocios.map((n) => ({
      ...n,
      sucursalesCount: db.sucursales.filter((s) => s.negocioId === n.id).length,
      usuariosCount: db.usuarios.filter((u) => u.negocioId === n.id).length,
      suscripcion: getSuscripcionActual(db, n.id),
    }));
    res.json(list);
  });

  router.post('/admin-plataforma/negocios', requireSuperAdmin, (req: AuthedRequest, res, next) => {
    try {
      const db = getDb();
      const schema = z.object({
        nombre: z.string().min(2),
        tipoNegocio: z.enum(['cafeteria', 'restaurante', 'bar', 'foodcourt', 'otro']).default('cafeteria'),
        moneda: z.string().default('USD'),
        adminNombre: z.string().min(2),
        adminEmail: z.string().email(),
        adminPassword: z.string().min(6),
        planId: z.string(),
        activarDirecto: z.boolean().default(true),
      });
      const body = schema.parse(req.body);
      const exists = db.usuarios.find((u) => u.email.toLowerCase() === body.adminEmail.toLowerCase());
      if (exists) throw new HttpError(409, 'EMAIL_DUPLICADO', 'El correo del admin ya existe.');

      const plan = db.planes.find((p) => p.id === body.planId);
      if (!plan) throw new HttpError(404, 'PLAN_NO_ENCONTRADO', 'Plan no encontrado.');

      const neg = {
        id: `neg-${uuid().slice(0, 8)}`,
        nombre: body.nombre,
        tipoNegocio: body.tipoNegocio,
        moneda: body.moneda,
        impuestoPct: 10,
        propinaSugeridaPct: 10,
        impresionHabilitada: true,
        requiereTurnoAbierto: true,
        configJson: { acento: '#0f766e' },
        onboardingCompletado: true,
        origenRegistro: 'manual' as const,
        creadoPorAdmin: true,
        createdAt: new Date().toISOString(),
      };
      db.negocios.push(neg);

      const suc = {
        id: `suc-${uuid().slice(0, 8)}`,
        negocioId: neg.id,
        nombre: 'Principal',
        activa: true,
        createdAt: new Date().toISOString(),
      };
      db.sucursales.push(suc);

      const usr = {
        id: `usr-${uuid().slice(0, 8)}`,
        negocioId: neg.id,
        email: body.adminEmail.toLowerCase(),
        passwordHash: bcrypt.hashSync(body.adminPassword, 10),
        nombre: body.adminNombre,
        rol: 'admin' as const,
        activo: true,
        createdAt: new Date().toISOString(),
      };
      db.usuarios.push(usr);
      db.usuarioSucursales.push({ usuarioId: usr.id, sucursalId: suc.id });

      const inicio = new Date();
      const fin = calcularPeriodoFin(inicio, plan.tipoPeriodo);
      const sub = {
        id: `sub-${uuid().slice(0, 8)}`,
        negocioId: neg.id,
        planId: plan.id,
        estado: body.activarDirecto ? ('activa' as const) : ('pendiente_pago' as const),
        metodoPago: 'efectivo' as const,
        esTrial: false,
        periodoInicio: body.activarDirecto ? inicio.toISOString() : null,
        periodoFin: body.activarDirecto && fin ? fin.toISOString() : null,
        autoRenovar: false,
        montoPagado: 0,
        moneda: neg.moneda,
        createdAt: inicio.toISOString(),
        updatedAt: inicio.toISOString(),
      };
      db.suscripciones.push(sub);

      if (body.activarDirecto) {
        db.pagosSuscripcion.push({
          id: `ps-${uuid().slice(0, 8)}`,
          suscripcionId: sub.id,
          negocioId: neg.id,
          monto: 0,
          moneda: neg.moneda,
          metodo: 'efectivo',
          estado: 'aprobado',
          notas: 'Activación directa por super admin',
          aprobadoPorId: req.superAdmin!.sub,
          aprobadoAt: inicio.toISOString(),
          createdAt: inicio.toISOString(),
        });
      }

      saveDb();
      res.status(201).json({ negocio: neg, sucursal: suc, suscripcion: sub });
    } catch (err) {
      next(err);
    }
  });

  // Impersonación (30 min token + ImpersonacionLog + Auditoria)
  router.post('/admin-plataforma/negocios/:id/impersonar', requireSuperAdmin, (req: AuthedRequest, res, next) => {
    try {
      const db = getDb();
      const negocio = db.negocios.find((n) => n.id === req.params.id);
      if (!negocio) throw new HttpError(404, 'NEGOCIO_NO_ENCONTRADO', 'Negocio no encontrado.');
      const adminUser = db.usuarios.find((u) => u.negocioId === negocio.id && u.rol === 'admin');
      if (!adminUser) throw new HttpError(404, 'ADMIN_NO_ENCONTRADO', 'No se encontró admin del negocio.');

      const log = {
        id: `imp-${uuid().slice(0, 8)}`,
        superAdminId: req.superAdmin!.sub,
        negocioId: negocio.id,
        motivo: String(req.body?.motivo || 'Soporte técnico desde consola de plataforma'),
        iniciadaAt: new Date().toISOString(),
        ip: req.ip || '127.0.0.1',
      };
      db.impersonacionLogs.push(log);

      const sucursales = db.sucursales.filter((s) => s.negocioId === negocio.id && s.activa);
      db.auditorias.push({
        id: uuid(),
        sucursalId: sucursales[0]?.id || null,
        usuarioId: adminUser.id,
        accion: 'impersonacion_iniciada',
        entidad: 'negocio',
        entidadId: negocio.id,
        motivo: log.motivo,
        payload: { superAdminEmail: req.superAdmin!.email },
        createdAt: new Date().toISOString(),
      });
      saveDb();

      const accessToken = signImpersonationToken({
        sub: adminUser.id,
        negocioId: negocio.id,
        rol: adminUser.rol,
        email: adminUser.email,
        nombre: adminUser.nombre,
        impersonatedBy: req.superAdmin!.email,
        impersonationLogId: log.id,
      });

      res.json({
        accessToken,
        refreshToken: accessToken,
        usuario: {
          id: adminUser.id,
          email: adminUser.email,
          nombre: adminUser.nombre,
          rol: adminUser.rol,
          negocioId: negocio.id,
          impersonatedBy: req.superAdmin!.email,
          impersonationLogId: log.id,
        },
        negocio,
        sucursales,
        suscripcion: getSuscripcionActual(db, negocio.id),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin-plataforma/impersonacion/:logId/finalizar', requireSuperAdmin, (req, res) => {
    const db = getDb();
    const log = db.impersonacionLogs.find((l) => l.id === req.params.logId);
    if (log) log.finalizadaAt = new Date().toISOString();
    saveDb();
    res.json({ ok: true });
  });

  // Solicitudes manuales
  router.get('/admin-plataforma/solicitudes', requireSuperAdmin, (req, res) => {
    const db = getDb();
    const estado = typeof req.query.estado === 'string' ? req.query.estado : undefined;
    let list = [...db.solicitudesSuscripcion];
    if (estado) list = list.filter((s) => s.estado === estado);
    list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    res.json(
      list.map((s) => {
        const neg = db.negocios.find((n) => n.id === s.negocioId);
        const plan = db.planes.find((p) => p.id === s.planId);
        const precio = neg && plan ? resolverPrecio(db, plan.id, neg.moneda) : null;
        return {
          ...s,
          negocioNombre: neg?.nombre || 'Negocio',
          negocioMoneda: neg?.moneda || 'USD',
          planNombre: plan?.nombre || 'Plan',
          montoEstimado: precio?.monto ?? plan?.precioBase ?? 0,
          moneda: precio?.moneda ?? neg?.moneda ?? 'USD',
        };
      })
    );
  });

  router.post('/admin-plataforma/solicitudes/:id/aprobar', requireSuperAdmin, (req: AuthedRequest, res, next) => {
    try {
      const db = getDb();
      const sol = db.solicitudesSuscripcion.find((s) => s.id === req.params.id);
      if (!sol || sol.estado !== 'pendiente') {
        throw new HttpError(400, 'SOLICITUD_INVALIDA', 'Solicitud no encontrada o ya procesada.');
      }
      const neg = db.negocios.find((n) => n.id === sol.negocioId)!;
      const plan = db.planes.find((p) => p.id === sol.planId)!;
      const precio = resolverPrecio(db, plan.id, neg.moneda) || { monto: plan.precioBase, moneda: neg.moneda };

      const inicio = new Date();
      const fin = calcularPeriodoFin(inicio, plan.tipoPeriodo);
      const sub = {
        id: `sub-${uuid().slice(0, 8)}`,
        negocioId: neg.id,
        planId: plan.id,
        estado: 'activa' as const,
        metodoPago: sol.metodo,
        esTrial: false,
        periodoInicio: inicio.toISOString(),
        periodoFin: fin ? fin.toISOString() : null,
        autoRenovar: false,
        montoPagado: precio.monto,
        moneda: precio.moneda,
        createdAt: inicio.toISOString(),
        updatedAt: inicio.toISOString(),
      };
      db.suscripciones.push(sub);

      db.pagosSuscripcion.push({
        id: `ps-${uuid().slice(0, 8)}`,
        suscripcionId: sub.id,
        negocioId: neg.id,
        monto: precio.monto,
        moneda: precio.moneda,
        metodo: sol.metodo,
        estado: 'aprobado',
        comprobanteUrl: sol.comprobanteUrl,
        notas: sol.notas,
        aprobadoPorId: req.superAdmin!.sub,
        aprobadoAt: inicio.toISOString(),
        createdAt: inicio.toISOString(),
      });

      sol.estado = 'aprobada';
      sol.procesadaPorId = req.superAdmin!.sub;
      sol.procesadaAt = inicio.toISOString();
      saveDb();
      res.json({ ok: true, solicitud: sol, suscripcion: sub });
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin-plataforma/solicitudes/:id/rechazar', requireSuperAdmin, (req: AuthedRequest, res, next) => {
    try {
      const db = getDb();
      const sol = db.solicitudesSuscripcion.find((s) => s.id === req.params.id);
      if (!sol || sol.estado !== 'pendiente') {
        throw new HttpError(400, 'SOLICITUD_INVALIDA', 'Solicitud inválida.');
      }
      sol.estado = 'rechazada';
      sol.procesadaPorId = req.superAdmin!.sub;
      sol.procesadaAt = new Date().toISOString();
      saveDb();
      res.json({ ok: true, solicitud: sol });
    } catch (err) {
      next(err);
    }
  });

  // Pagos globales & Factura
  router.get('/admin-plataforma/pagos', requireSuperAdmin, (_req, res) => {
    const db = getDb();
    const list = [...db.pagosSuscripcion]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((p) => {
        const neg = db.negocios.find((n) => n.id === p.negocioId);
        const sub = db.suscripciones.find((s) => s.id === p.suscripcionId);
        const plan = sub ? db.planes.find((pl) => pl.id === sub.planId) : undefined;
        return { ...p, negocioNombre: neg?.nombre || 'Negocio', planNombre: plan?.nombre || 'Plan' };
      });
    res.json(list);
  });

  router.get('/admin-plataforma/pagos/:id/invoice.pdf', requireSuperAdmin, async (req, res, next) => {
    try {
      const db = getDb();
      const { buffer, numeroFactura } = await buildInvoicePdfBuffer(db, req.params.id);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="factura-${numeroFactura}.pdf"`);
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  });

  // Extender suscripción
  router.post('/admin-plataforma/suscripciones/:id/extender', requireSuperAdmin, (req, res, next) => {
    try {
      const db = getDb();
      const dias = Number(req.body?.dias || 30);
      const sub = db.suscripciones.find((s) => s.id === req.params.id);
      if (!sub) throw new HttpError(404, 'SUSCRIPCION_NO_ENCONTRADA', 'Suscripción no encontrada.');
      const base = sub.periodoFin && new Date(sub.periodoFin).getTime() > Date.now()
        ? new Date(sub.periodoFin)
        : new Date();
      base.setDate(base.getDate() + dias);
      sub.periodoFin = base.toISOString();
      sub.estado = 'activa';
      sub.updatedAt = new Date().toISOString();
      saveDb();
      res.json(sub);
    } catch (err) {
      next(err);
    }
  });

  // Reportes ingresos / MRR
  router.get('/admin-plataforma/reportes/mrr', requireSuperAdmin, (_req, res) => {
    const db = getDb();
    let mrr = 0;
    let activos = 0;
    let porVencer = 0;
    const vencimientos: unknown[] = [];

    for (const neg of db.negocios) {
      const sub = getSuscripcionActual(db, neg.id);
      if (!sub) continue;
      if (sub.estado === 'activa') {
        activos += 1;
        if (!sub.esTrial && sub.plan) {
          mrr += sub.plan.tipoPeriodo === 'anual' ? sub.plan.precioBase / 12 : sub.plan.precioBase;
        }
        if (sub.diasRestantes !== null && sub.diasRestantes !== undefined && sub.diasRestantes <= 14) {
          porVencer += 1;
          vencimientos.push({
            negocioId: neg.id,
            negocioNombre: neg.nombre,
            planNombre: sub.plan?.nombre || '-',
            diasRestantes: sub.diasRestantes,
            esTrial: sub.esTrial,
            periodoFin: sub.periodoFin || sub.trialFinalizaAt,
          });
        }
      }
    }

    const ingresosMes = round2(
      db.pagosSuscripcion
        .filter((p) => p.estado === 'aprobado')
        .reduce((s, p) => s + Number(p.monto), 0)
    );
    const solicitudesPendientes = db.solicitudesSuscripcion.filter((s) => s.estado === 'pendiente').length;

    const serieMensual = [
      { mes: 'Jul', ingresos: 420 },
      { mes: 'Ago', ingresos: 580 },
      { mes: 'Sep', ingresos: 710 },
      { mes: 'Oct', ingresos: 860 },
      { mes: 'Nov', ingresos: 980 },
      { mes: 'Dic', ingresos: Math.max(1090, Math.round(ingresosMes + mrr)) },
    ];

    res.json({
      mrr: round2(mrr),
      negociosTotales: db.negocios.length,
      negociosActivos: activos,
      porVencer,
      solicitudesPendientes,
      ingresosMes,
      vencimientos,
      serieMensual,
    });
  });

  return router;
}
