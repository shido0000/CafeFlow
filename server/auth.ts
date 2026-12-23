import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';
import { getDb } from './store.ts';
import { HttpError, getSuscripcionActual } from './helpers.ts';
import type { RolUsuario } from '../src/types/cafeflow.ts';

const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
const JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET || crypto.randomBytes(32).toString('hex');

export interface UserJwtPayload {
  sub: string;
  negocioId: string;
  rol: RolUsuario;
  email: string;
  nombre: string;
  type: 'access' | 'refresh';
  impersonatedBy?: string;
  impersonationLogId?: string;
}

export interface SuperJwtPayload {
  sub: string;
  email: string;
  nombre: string;
  scope: 'super_admin';
  type: 'access' | 'refresh';
}

export interface AuthedRequest extends Request {
  user?: UserJwtPayload;
  superAdmin?: SuperJwtPayload;
  sucursalId?: string;
}

export function signUserTokens(payload: Omit<UserJwtPayload, 'type'>) {
  const accessToken = jwt.sign({ ...payload, type: 'access' }, JWT_SECRET, {
    expiresIn: (process.env.JWT_EXPIRES || '8h') as jwt.SignOptions['expiresIn'],
  });
  const refreshToken = jwt.sign({ ...payload, type: 'refresh' }, JWT_REFRESH_SECRET, {
    expiresIn: (process.env.JWT_REFRESH_EXPIRES || '7d') as jwt.SignOptions['expiresIn'],
  });
  return { accessToken, refreshToken };
}

export function signImpersonationToken(payload: Omit<UserJwtPayload, 'type'>) {
  return jwt.sign({ ...payload, type: 'access' }, JWT_SECRET, {
    expiresIn: '30m',
  });
}

export function signSuperTokens(payload: Omit<SuperJwtPayload, 'type' | 'scope'>) {
  const accessToken = jwt.sign(
    { ...payload, scope: 'super_admin', type: 'access' },
    JWT_SECRET,
    { expiresIn: '8h' }
  );
  const refreshToken = jwt.sign(
    { ...payload, scope: 'super_admin', type: 'refresh' },
    JWT_REFRESH_SECRET,
    { expiresIn: '7d' }
  );
  return { accessToken, refreshToken };
}

export function verifyUserRefresh(token: string): UserJwtPayload {
  return jwt.verify(token, JWT_REFRESH_SECRET) as UserJwtPayload;
}

export function verifySuperRefresh(token: string): SuperJwtPayload {
  return jwt.verify(token, JWT_REFRESH_SECRET) as SuperJwtPayload;
}

function extractBearer(req: Request): string | null {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) return auth.slice(7).trim();
  const q = req.query.token;
  if (typeof q === 'string' && q.length > 0) return q;
  return null;
}

export function requireAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  try {
    const token = extractBearer(req);
    if (!token) throw new HttpError(401, 'NO_AUTENTICADO', 'Se requiere iniciar sesión.');
    const decoded = jwt.verify(token, JWT_SECRET) as UserJwtPayload;
    if (decoded.type !== 'access' || !decoded.negocioId) {
      throw new HttpError(401, 'TOKEN_INVALIDO', 'Token inválido.');
    }
    req.user = decoded;
    next();
  } catch (err) {
    if (err instanceof HttpError) return next(err);
    next(new HttpError(401, 'TOKEN_EXPIRADO', 'Tu sesión ha expirado.'));
  }
}

export function requireSucursal(req: AuthedRequest, _res: Response, next: NextFunction) {
  try {
    const user = req.user;
    if (!user) throw new HttpError(401, 'NO_AUTENTICADO', 'Se requiere iniciar sesión.');
    const db = getDb();
    const headerSuc = req.headers['x-sucursal-id'];
    const requestedId =
      typeof headerSuc === 'string' && headerSuc.trim() ? headerSuc.trim() : undefined;

    const assignedIds = db.usuarioSucursales
      .filter((us) => us.usuarioId === user.sub)
      .map((us) => us.sucursalId);

    const negocioSucs = db.sucursales.filter(
      (s) => s.negocioId === user.negocioId && s.activa
    );

    const allowedIds =
      user.rol === 'admin' || user.impersonatedBy
        ? negocioSucs.map((s) => s.id)
        : assignedIds.filter((id) => negocioSucs.some((s) => s.id === id));

    const target = requestedId || allowedIds[0];
    if (!target || !allowedIds.includes(target)) {
      throw new HttpError(403, 'SUCURSAL_NO_AUTORIZADA', 'No tienes acceso a esta sucursal.');
    }
    req.sucursalId = target;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireSuscripcionActiva(
  req: AuthedRequest,
  _res: Response,
  next: NextFunction
) {
  try {
    if (!req.user) throw new HttpError(401, 'NO_AUTENTICADO', 'Se requiere iniciar sesión.');
    const db = getDb();
    const sub = getSuscripcionActual(db, req.user.negocioId);
    if (!sub) {
      throw new HttpError(403, 'SUSCRIPCION_INACTIVA', 'El negocio no tiene suscripción.');
    }
    if (sub.estado === 'suspendida' || sub.estado === 'cancelada') {
      throw new HttpError(
        403,
        'SUSCRIPCION_INACTIVA',
        'Tu suscripción está suspendida. Regulariza tu pago para continuar.'
      );
    }
    if (sub.estado === 'pendiente_pago') {
      throw new HttpError(
        403,
        'SUSCRIPCION_INACTIVA',
        'Tu suscripción está pendiente de pago.'
      );
    }
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRoles(roles: RolUsuario[]) {
  return (req: AuthedRequest, _res: Response, next: NextFunction) => {
    if (!req.user) return next(new HttpError(401, 'NO_AUTENTICADO', 'No autenticado.'));
    if (!roles.includes(req.user.rol)) {
      return next(
        new HttpError(403, 'ROL_NO_AUTORIZADO', 'No tienes permiso para realizar esta acción.')
      );
    }
    next();
  };
}

export function requireSuperAdmin(req: AuthedRequest, _res: Response, next: NextFunction) {
  try {
    const token = extractBearer(req);
    if (!token) throw new HttpError(401, 'NO_AUTENTICADO', 'Acceso restringido.');
    const decoded = jwt.verify(token, JWT_SECRET) as SuperJwtPayload;
    if (decoded.scope !== 'super_admin' || decoded.type !== 'access') {
      throw new HttpError(403, 'NO_AUTORIZADO', 'Se requieren privilegios de super admin.');
    }
    req.superAdmin = decoded;
    next();
  } catch (err) {
    if (err instanceof HttpError) return next(err);
    next(new HttpError(401, 'TOKEN_EXPIRADO', 'Sesión de super admin expirada.'));
  }
}
