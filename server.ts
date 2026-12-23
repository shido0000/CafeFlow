import 'dotenv/config';
import http from 'http';
import path from 'path';
import fs from 'fs';
import express, { type Request, type Response, type NextFunction } from 'express';
import { Server as SocketIOServer } from 'socket.io';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { getDb, saveDb, uuid } from './server/store.ts';
import {
  HttpError,
  getSuscripcionActual,
  hydratePlan,
  normalizeEmail,
} from './server/helpers.ts';
import {
  requireAuth,
  signUserTokens,
  verifyUserRefresh,
  type AuthedRequest,
} from './server/auth.ts';
import { createPosRouter } from './server/routes/pos.ts';
import { createAdminRouter } from './server/routes/admin.ts';
import { createPlataformaRouter } from './server/routes/plataforma.ts';

async function bootstrap() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '5mb' }));

  const server = http.createServer(app);
  const io = new SocketIOServer(server, {
    cors: { origin: true, credentials: true },
  });

  io.on('connection', (socket) => {
    socket.on('join:sucursal', (sucursalId: string) => {
      if (typeof sucursalId === 'string' && sucursalId.length > 0) {
        socket.join(`sucursal:${sucursalId}`);
      }
    });
    socket.on('leave:sucursal', (sucursalId: string) => {
      if (typeof sucursalId === 'string' && sucursalId.length > 0) {
        socket.leave(`sucursal:${sucursalId}`);
      }
    });
  });

  // Initialize DB seed immediately
  getDb();

  const api = express.Router();

  // Health check
  api.get('/health', (_req, res) => {
    res.json({ ok: true, service: 'CafeFlow API', timestamp: new Date().toISOString() });
  });

  // Public plans for onboarding
  api.get('/public/planes', (_req, res) => {
    const db = getDb();
    res.json(
      db.planes
        .filter((p) => p.activo && p.esPublico)
        .sort((a, b) => a.orden - b.orden)
        .map((p) => hydratePlan(db, p))
    );
  });

  // Auth
  api.post('/auth/login', (req, res, next) => {
    try {
      const schema = z.object({ email: z.string().min(3), password: z.string().min(1) });
      const { email, password } = schema.parse(req.body);
      const db = getDb();
      const targetNorm = normalizeEmail(email);
      const user = db.usuarios.find(
        (u) => normalizeEmail(u.email) === targetNorm && u.activo
      );
      if (!user || !user.passwordHash || !bcrypt.compareSync(password, user.passwordHash)) {
        throw new HttpError(401, 'CREDENCIALES_INVALIDAS', 'Correo o contraseña incorrectos.');
      }
      const negocio = db.negocios.find((n) => n.id === user.negocioId)!;
      const assignedIds = db.usuarioSucursales
        .filter((us) => us.usuarioId === user.id)
        .map((us) => us.sucursalId);
      const sucursales =
        user.rol === 'admin'
          ? db.sucursales.filter((s) => s.negocioId === negocio.id && s.activa)
          : db.sucursales.filter((s) => s.negocioId === negocio.id && s.activa && assignedIds.includes(s.id));

      const tokens = signUserTokens({
        sub: user.id,
        negocioId: negocio.id,
        rol: user.rol,
        email: user.email,
        nombre: user.nombre,
      });

      res.json({
        ...tokens,
        usuario: {
          id: user.id,
          email: user.email,
          nombre: user.nombre,
          rol: user.rol,
          negocioId: negocio.id,
        },
        negocio,
        sucursales,
        suscripcion: getSuscripcionActual(db, negocio.id),
      });
    } catch (err) {
      next(err);
    }
  });

  api.post('/auth/refresh', (req, res, next) => {
    try {
      const { refreshToken } = req.body || {};
      const decoded = verifyUserRefresh(String(refreshToken || ''));
      const tokens = signUserTokens({
        sub: decoded.sub,
        negocioId: decoded.negocioId,
        rol: decoded.rol,
        email: decoded.email,
        nombre: decoded.nombre,
      });
      res.json(tokens);
    } catch {
      next(new HttpError(401, 'TOKEN_INVALIDO', 'Refresh token inválido.'));
    }
  });

  api.get('/auth/me', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const db = getDb();
      const user = db.usuarios.find((u) => u.id === req.user!.sub);
      if (!user) throw new HttpError(404, 'USUARIO_NO_ENCONTRADO', 'Usuario no encontrado.');
      const negocio = db.negocios.find((n) => n.id === user.negocioId)!;
      const assignedIds = db.usuarioSucursales
        .filter((us) => us.usuarioId === user.id)
        .map((us) => us.sucursalId);
      const sucursales =
        user.rol === 'admin' || req.user?.impersonatedBy
          ? db.sucursales.filter((s) => s.negocioId === negocio.id && s.activa)
          : db.sucursales.filter((s) => s.negocioId === negocio.id && s.activa && assignedIds.includes(s.id));

      res.json({
        usuario: {
          id: user.id,
          email: user.email,
          nombre: user.nombre,
          rol: user.rol,
          negocioId: negocio.id,
          impersonatedBy: req.user?.impersonatedBy,
          impersonationLogId: req.user?.impersonationLogId,
        },
        negocio,
        sucursales,
        suscripcion: getSuscripcionActual(db, negocio.id),
      });
    } catch (err) {
      next(err);
    }
  });

  // Onboarding (Auto-registro público)
  api.post('/onboarding/registro', (req, res, next) => {
    try {
      const schema = z.object({
        negocioNombre: z.string().min(2),
        tipoNegocio: z.enum(['cafeteria', 'restaurante', 'bar', 'foodcourt', 'otro']).default('cafeteria'),
        moneda: z.enum(['USD', 'EUR', 'MXN', 'CUP']).default('USD'),
        adminNombre: z.string().min(2),
        adminEmail: z.string().email(),
        adminPassword: z.string().min(6),
        planId: z.string(),
        iniciarTrial: z.boolean().default(true),
      });
      const body = schema.parse(req.body);
      const db = getDb();
      const exists = db.usuarios.find(
        (u) => normalizeEmail(u.email) === normalizeEmail(body.adminEmail)
      );
      if (exists) throw new HttpError(409, 'EMAIL_DUPLICADO', 'Este correo ya está registrado.');
      const plan = db.planes.find((p) => p.id === body.planId && p.activo);
      if (!plan) throw new HttpError(404, 'PLAN_NO_ENCONTRADO', 'Plan no encontrado.');

      if (body.iniciarTrial && plan.trialDias <= 0) {
        throw new HttpError(400, 'PLAN_SIN_TRIAL', `El plan ${plan.nombre} no ofrece prueba gratuita.`);
      }

      const now = new Date();
      const negocio = {
        id: `neg-${uuid().slice(0, 8)}`,
        nombre: body.negocioNombre,
        tipoNegocio: body.tipoNegocio,
        moneda: body.moneda,
        impuestoPct: 10,
        propinaSugeridaPct: 10,
        impresionHabilitada: true,
        requiereTurnoAbierto: true,
        configJson: { acento: '#0f766e' },
        onboardingCompletado: true,
        origenRegistro: 'auto_registro' as const,
        creadoPorAdmin: false,
        createdAt: now.toISOString(),
      };
      db.negocios.push(negocio);

      const sucursal = {
        id: `suc-${uuid().slice(0, 8)}`,
        negocioId: negocio.id,
        nombre: 'Principal',
        activa: true,
        createdAt: now.toISOString(),
      };
      db.sucursales.push(sucursal);

      const usuario = {
        id: `usr-${uuid().slice(0, 8)}`,
        negocioId: negocio.id,
        email: body.adminEmail.toLowerCase(),
        passwordHash: bcrypt.hashSync(body.adminPassword, 10),
        nombre: body.adminNombre,
        rol: 'admin' as const,
        activo: true,
        createdAt: now.toISOString(),
      };
      db.usuarios.push(usuario);
      db.usuarioSucursales.push({ usuarioId: usuario.id, sucursalId: sucursal.id });

      // Default 4 tables + 1 category so new businesses can start quickly
      for (let i = 1; i <= 4; i++) {
        db.mesas.push({
          id: `mesa-${uuid().slice(0, 8)}`,
          sucursalId: sucursal.id,
          numero: String(i),
          zona: 'Salón',
          capacidad: 4,
          qrToken: uuid(),
          activa: true,
        });
      }
      db.categorias.push({
        id: `cat-${uuid().slice(0, 8)}`,
        negocioId: negocio.id,
        nombre: 'General',
        orden: 1,
        activa: true,
        estacion: 'cocina',
      });

      const esTrial = body.iniciarTrial && plan.trialDias > 0;
      const fin = esTrial
        ? new Date(now.getTime() + plan.trialDias * 86400000).toISOString()
        : null;

      db.suscripciones.push({
        id: `sub-${uuid().slice(0, 8)}`,
        negocioId: negocio.id,
        planId: plan.id,
        estado: esTrial ? 'activa' : 'pendiente_pago',
        metodoPago: 'transferencia',
        esTrial,
        trialFinalizaAt: fin,
        periodoInicio: esTrial ? now.toISOString() : null,
        periodoFin: fin,
        autoRenovar: false,
        montoPagado: 0,
        moneda: body.moneda,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      });

      saveDb();

      const tokens = signUserTokens({
        sub: usuario.id,
        negocioId: negocio.id,
        rol: usuario.rol,
        email: usuario.email,
        nombre: usuario.nombre,
      });

      res.status(201).json({
        ...tokens,
        usuario: {
          id: usuario.id,
          email: usuario.email,
          nombre: usuario.nombre,
          rol: usuario.rol,
          negocioId: negocio.id,
        },
        negocio,
        sucursales: [sucursal],
        suscripcion: getSuscripcionActual(db, negocio.id),
      });
    } catch (err) {
      next(err);
    }
  });

  // Feature routers
  api.use(createPosRouter(io));
  api.use(createAdminRouter());
  api.use(createPlataformaRouter());

  app.use('/api', api);

  // Error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      return res.status(err.status).json({
        code: err.code,
        message: err.message,
        details: err.details,
      });
    }
    if (err instanceof z.ZodError) {
      return res.status(400).json({
        code: 'VALIDACION_ERROR',
        message: err.issues[0]?.message || 'Datos inválidos.',
        details: err.issues,
      });
    }
    console.error('[API ERROR]', err);
    res.status(500).json({
      code: 'ERROR_INTERNO',
      message: 'Error interno del servidor.',
    });
  });

  // Frontend serving (Vite dev middleware or static dist)
  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.use((_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.API_PORT || process.env.PORT || 3000);
  server.listen(port, '0.0.0.0', () => {
    console.log(`CafeFlow server running at http://localhost:${port}`);
  });
}

bootstrap();
