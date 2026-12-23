import { Router } from 'express';
import { z } from 'zod';
import QRCode from 'qrcode';
import { getDb, saveDb, uuid } from '../store.ts';
import {
  HttpError,
  assertFeature,
  assertLimite,
  hydratePedido,
  recalcularPedido,
  round2,
  generarTrabajosComanda,
  generarTrabajoRecibo,
} from '../helpers.ts';
import {
  requireAuth,
  requireSucursal,
  requireSuscripcionActiva,
  requireRoles,
  type AuthedRequest,
} from '../auth.ts';
import type { Server as SocketIOServer } from 'socket.io';
import type {
  Pedido,
  PedidoItem,
  Pago,
  MetodoPago,
  ModificadorSeleccionado,
  EstadoItem,
} from '../../src/types/cafeflow.ts';

export function createPosRouter(io: SocketIOServer): Router {
  const router = Router();

  const emitRoom = (sucursalId: string, event: string, payload: unknown) => {
    io.to(`sucursal:${sucursalId}`).emit(event, payload);
  };

  // ==========================================
  // PÚBLICO QR (SIN LOGIN)
  // ==========================================
  router.get('/public/menu/:qrToken', (req, res, next) => {
    try {
      const db = getDb();
      const mesa = db.mesas.find((m) => m.qrToken === req.params.qrToken && m.activa);
      if (!mesa) throw new HttpError(404, 'MESA_NO_ENCONTRADA', 'Código QR de mesa inválido.');
      const sucursal = db.sucursales.find((s) => s.id === mesa.sucursalId && s.activa);
      if (!sucursal) throw new HttpError(404, 'SUCURSAL_NO_ENCONTRADA', 'Sucursal no disponible.');
      const negocio = db.negocios.find((n) => n.id === sucursal.negocioId);
      if (!negocio) throw new HttpError(404, 'NEGOCIO_NO_ENCONTRADO', 'Negocio no disponible.');

      const categorias = db.categorias
        .filter((c) => c.negocioId === negocio.id && c.activa)
        .sort((a, b) => a.orden - b.orden);

      const productos = db.productos
        .filter((p) => p.negocioId === negocio.id && p.disponible)
        .map((p) => ({
          ...p,
          categoriaNombre: categorias.find((c) => c.id === p.categoriaId)?.nombre || 'General',
          modificadores: db.modificadores.filter((m) => m.productoId === p.id),
        }));

      res.json({
        mesa: { id: mesa.id, numero: mesa.numero, zona: mesa.zona, capacidad: mesa.capacidad, qrToken: mesa.qrToken },
        sucursal: { id: sucursal.id, nombre: sucursal.nombre, direccion: sucursal.direccion },
        negocio: {
          id: negocio.id,
          nombre: negocio.nombre,
          tipoNegocio: negocio.tipoNegocio,
          moneda: negocio.moneda,
          impuestoPct: negocio.impuestoPct,
          propinaSugeridaPct: negocio.propinaSugeridaPct,
          acento: negocio.configJson?.acento || '#0f766e',
        },
        categorias,
        productos,
      });
    } catch (err) {
      next(err);
    }
  });

  const qrOrderSchema = z.object({
    qrToken: z.string().min(1),
    items: z
      .array(
        z.object({
          productoId: z.string().min(1),
          cantidad: z.number().positive(),
          modificadores: z
            .array(
              z.object({
                modificadorId: z.string(),
                modificadorNombre: z.string(),
                opcionNombre: z.string(),
                precioExtra: z.number().min(0),
              })
            )
            .optional()
            .default([]),
          notas: z.string().max(300).optional(),
        })
      )
      .min(1),
  });

  router.post('/public/pedidos', (req, res, next) => {
    try {
      const parsed = qrOrderSchema.parse(req.body);
      const db = getDb();
      const mesa = db.mesas.find((m) => m.qrToken === parsed.qrToken && m.activa);
      if (!mesa) throw new HttpError(404, 'MESA_NO_ENCONTRADA', 'Mesa no válida.');
      const sucursal = db.sucursales.find((s) => s.id === mesa.sucursalId);
      if (!sucursal) throw new HttpError(404, 'SUCURSAL_NO_ENCONTRADA', 'Sucursal no válida.');

      // Cliente QR siempre crea una orden nueva con origen='qr_cliente'
      const pedido: Pedido = {
        id: `ped-${uuid().slice(0, 8)}`,
        sucursalId: sucursal.id,
        mesaId: mesa.id,
        meseroId: null,
        origen: 'qr_cliente',
        estado: 'enviado',
        subtotal: 0,
        impuesto: 0,
        propina: 0,
        total: 0,
        syncId: uuid(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      db.pedidos.push(pedido);

      for (const itemIn of parsed.items) {
        const prod = db.productos.find(
          (p) => p.id === itemIn.productoId && p.negocioId === sucursal.negocioId
        );
        if (!prod || !prod.disponible) {
          throw new HttpError(400, 'PRODUCTO_NO_DISPONIBLE', 'Uno de los productos no está disponible.');
        }
        const pi: PedidoItem = {
          id: `pi-${uuid().slice(0, 8)}`,
          pedidoId: pedido.id,
          productoId: prod.id,
          nombreSnapshot: prod.nombre,
          precioSnapshot: Number(prod.precio),
          cantidad: itemIn.cantidad,
          modificadoresJson: itemIn.modificadores as ModificadorSeleccionado[],
          notas: itemIn.notas || null,
          estadoItem: 'enviado',
          enviadoCocina: true,
          syncId: uuid(),
        };
        db.pedidoItems.push(pi);
      }

      recalcularPedido(db, pedido, 0);
      const printJobs = generarTrabajosComanda(db, pedido);
      saveDb();

      emitRoom(sucursal.id, 'pedido:creado', { pedidoId: pedido.id, mesaId: mesa.id, origen: 'qr_cliente' });
      res.status(201).json({ pedido: hydratePedido(db, pedido), printJobs });
    } catch (err) {
      next(err);
    }
  });

  router.get('/public/pedidos/:id', (req, res, next) => {
    try {
      const db = getDb();
      const pedido = db.pedidos.find((p) => p.id === req.params.id);
      if (!pedido) throw new HttpError(404, 'PEDIDO_NO_ENCONTRADO', 'Pedido no encontrado.');
      res.json(hydratePedido(db, pedido));
    } catch (err) {
      next(err);
    }
  });

  // QR PNG Download endpoint
  router.get('/mesas/:id/qr.png', requireAuth, requireSucursal, async (req: AuthedRequest, res, next) => {
    try {
      const db = getDb();
      const mesa = db.mesas.find((m) => m.id === req.params.id && m.sucursalId === req.sucursalId);
      if (!mesa) throw new HttpError(404, 'MESA_NO_ENCONTRADA', 'Mesa no encontrada.');
      const host = `${req.protocol}://${req.get('host')}`;
      const qrUrl = `${host}/m/${mesa.qrToken}`;
      const pngBuffer = await QRCode.toBuffer(qrUrl, {
        width: 420,
        margin: 2,
        color: { dark: '#0f172a', light: '#ffffff' },
      });
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Content-Disposition', `attachment; filename="mesa-${mesa.numero}-qr.png"`);
      res.send(pngBuffer);
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // PROTECTED POS ROUTES
  // ==========================================
  router.get('/mesas', requireAuth, requireSucursal, (req: AuthedRequest, res) => {
    const db = getDb();
    const mesas = db.mesas
      .filter((m) => m.sucursalId === req.sucursalId && m.activa)
      .sort((a, b) => Number(a.numero) - Number(b.numero) || a.numero.localeCompare(b.numero))
      .map((mesa) => {
        const ordenesActivas = db.pedidos
          .filter(
            (p) =>
              p.mesaId === mesa.id &&
              p.estado !== 'pagado' &&
              p.estado !== 'anulado'
          )
          .map((p) => hydratePedido(db, p));
        let estadoMesa: 'libre' | 'ocupada' | 'por_cobrar' = 'libre';
        if (ordenesActivas.some((o) => o.estado === 'por_cobrar')) {
          estadoMesa = 'por_cobrar';
        } else if (ordenesActivas.length > 0) {
          estadoMesa = 'ocupada';
        }
        return {
          ...mesa,
          estadoMesa,
          ordenesAbiertas: ordenesActivas.length,
          totalAbierto: round2(ordenesActivas.reduce((s, o) => s + Number(o.total), 0)),
          ordenes: ordenesActivas,
        };
      });
    res.json(mesas);
  });

  router.get('/catalogo', requireAuth, requireSucursal, (req: AuthedRequest, res) => {
    const db = getDb();
    const categorias = db.categorias
      .filter((c) => c.negocioId === req.user!.negocioId && c.activa)
      .sort((a, b) => a.orden - b.orden);
    const productos = db.productos
      .filter((p) => p.negocioId === req.user!.negocioId)
      .map((p) => ({
        ...p,
        categoriaNombre: categorias.find((c) => c.id === p.categoriaId)?.nombre || 'General',
        modificadores: db.modificadores.filter((m) => m.productoId === p.id),
      }));
    res.json({ categorias, productos });
  });

  // Pedidos
  router.get('/pedidos', requireAuth, requireSucursal, (req: AuthedRequest, res) => {
    const db = getDb();
    const estado = typeof req.query.estado === 'string' ? req.query.estado : undefined;
    const mesaId = typeof req.query.mesaId === 'string' ? req.query.mesaId : undefined;
    const meseroId = typeof req.query.meseroId === 'string' ? req.query.meseroId : undefined;

    let list = db.pedidos.filter((p) => p.sucursalId === req.sucursalId);
    if (estado) {
      const estados = estado.split(',').map((e) => e.trim());
      list = list.filter((p) => estados.includes(p.estado));
    }
    if (mesaId) list = list.filter((p) => p.mesaId === mesaId);
    if (meseroId) list = list.filter((p) => p.meseroId === meseroId);

    list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    res.json(list.map((p) => hydratePedido(db, p)));
  });

  router.get('/pedidos/:id', requireAuth, requireSucursal, (req: AuthedRequest, res, next) => {
    try {
      const db = getDb();
      const pedido = db.pedidos.find(
        (p) => p.id === req.params.id && p.sucursalId === req.sucursalId
      );
      if (!pedido) throw new HttpError(404, 'PEDIDO_NO_ENCONTRADO', 'Pedido no encontrado.');
      res.json(hydratePedido(db, pedido));
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/pedidos',
    requireAuth,
    requireSucursal,
    requireSuscripcionActiva,
    (req: AuthedRequest, res, next) => {
      try {
        const db = getDb();
        const schema = z.object({
          mesaId: z.string().min(1),
          syncId: z.string().optional(),
          items: z
            .array(
              z.object({
                productoId: z.string(),
                cantidad: z.number().positive(),
                modificadores: z.array(z.any()).optional().default([]),
                notas: z.string().optional(),
              })
            )
            .optional(),
        });
        const body = schema.parse(req.body);
        const mesa = db.mesas.find((m) => m.id === body.mesaId && m.sucursalId === req.sucursalId);
        if (!mesa) throw new HttpError(404, 'MESA_NO_ENCONTRADA', 'Mesa no encontrada.');

        const pedido: Pedido = {
          id: `ped-${uuid().slice(0, 8)}`,
          sucursalId: req.sucursalId!,
          mesaId: mesa.id,
          meseroId: req.user!.sub,
          origen: 'mesero',
          estado: 'abierto',
          subtotal: 0,
          impuesto: 0,
          propina: 0,
          total: 0,
          syncId: body.syncId || uuid(),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        db.pedidos.push(pedido);

        if (body.items && body.items.length > 0) {
          for (const itemIn of body.items) {
            const prod = db.productos.find(
              (p) => p.id === itemIn.productoId && p.negocioId === req.user!.negocioId
            );
            if (!prod) continue;
            db.pedidoItems.push({
              id: `pi-${uuid().slice(0, 8)}`,
              pedidoId: pedido.id,
              productoId: prod.id,
              nombreSnapshot: prod.nombre,
              precioSnapshot: Number(prod.precio),
              cantidad: itemIn.cantidad,
              modificadoresJson: (itemIn.modificadores || []) as ModificadorSeleccionado[],
              notas: itemIn.notas || null,
              estadoItem: 'enviado',
              enviadoCocina: false,
              syncId: uuid(),
            });
          }
          recalcularPedido(db, pedido);
        }

        saveDb();
        emitRoom(req.sucursalId!, 'pedido:creado', { pedidoId: pedido.id, mesaId: mesa.id });
        res.status(201).json(hydratePedido(db, pedido));
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/pedidos/:id/items',
    requireAuth,
    requireSucursal,
    requireSuscripcionActiva,
    (req: AuthedRequest, res, next) => {
      try {
        const db = getDb();
        const pedido = db.pedidos.find(
          (p) => p.id === req.params.id && p.sucursalId === req.sucursalId
        );
        if (!pedido) throw new HttpError(404, 'PEDIDO_NO_ENCONTRADO', 'Pedido no encontrado.');
        if (pedido.estado === 'pagado' || pedido.estado === 'anulado') {
          throw new HttpError(409, 'PEDIDO_CERRADO', 'No se pueden agregar ítems a un pedido cerrado.');
        }

        const schema = z.object({
          productoId: z.string().min(1),
          cantidad: z.number().positive(),
          modificadores: z.array(z.any()).optional().default([]),
          notas: z.string().max(300).optional(),
          syncId: z.string().optional(),
        });
        const body = schema.parse(req.body);
        const prod = db.productos.find(
          (p) => p.id === body.productoId && p.negocioId === req.user!.negocioId
        );
        if (!prod) throw new HttpError(404, 'PRODUCTO_NO_ENCONTRADO', 'Producto no encontrado.');

        const item: PedidoItem = {
          id: `pi-${uuid().slice(0, 8)}`,
          pedidoId: pedido.id,
          productoId: prod.id,
          nombreSnapshot: prod.nombre,
          precioSnapshot: Number(prod.precio),
          cantidad: body.cantidad,
          modificadoresJson: body.modificadores as ModificadorSeleccionado[],
          notas: body.notas || null,
          estadoItem: 'enviado',
          enviadoCocina: false,
          syncId: body.syncId || uuid(),
        };
        db.pedidoItems.push(item);
        recalcularPedido(db, pedido);
        saveDb();

        emitRoom(req.sucursalId!, 'item:creado', { pedidoId: pedido.id, itemId: item.id });
        res.status(201).json(hydratePedido(db, pedido));
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/pedidos/:id/items/:itemId',
    requireAuth,
    requireSucursal,
    requireSuscripcionActiva,
    (req: AuthedRequest, res, next) => {
      try {
        const db = getDb();
        const pedido = db.pedidos.find(
          (p) => p.id === req.params.id && p.sucursalId === req.sucursalId
        );
        if (!pedido) throw new HttpError(404, 'PEDIDO_NO_ENCONTRADO', 'Pedido no encontrado.');
        if (pedido.estado === 'pagado' || pedido.estado === 'anulado') {
          throw new HttpError(409, 'PEDIDO_CERRADO', 'Pedido cerrado.');
        }
        db.pedidoItems = db.pedidoItems.filter(
          (i) => !(i.id === req.params.itemId && i.pedidoId === pedido.id)
        );
        recalcularPedido(db, pedido);
        saveDb();
        emitRoom(req.sucursalId!, 'pedido:actualizado', { pedidoId: pedido.id, estado: pedido.estado });
        res.json(hydratePedido(db, pedido));
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/pedidos/:id/enviar',
    requireAuth,
    requireSucursal,
    requireSuscripcionActiva,
    (req: AuthedRequest, res, next) => {
      try {
        const db = getDb();
        const pedido = db.pedidos.find(
          (p) => p.id === req.params.id && p.sucursalId === req.sucursalId
        );
        if (!pedido) throw new HttpError(404, 'PEDIDO_NO_ENCONTRADO', 'Pedido no encontrado.');
        const items = db.pedidoItems.filter((i) => i.pedidoId === pedido.id);
        if (items.length === 0) {
          throw new HttpError(400, 'PEDIDO_VACIO', 'Agrega al menos un producto antes de enviar.');
        }
        items.forEach((i) => {
          i.enviadoCocina = true;
          if (!i.estadoItem) i.estadoItem = 'enviado';
        });
        pedido.estado = 'enviado';
        recalcularPedido(db, pedido);
        const printJobs = generarTrabajosComanda(db, pedido);
        saveDb();

        emitRoom(req.sucursalId!, 'pedido:creado', { pedidoId: pedido.id, mesaId: pedido.mesaId });
        emitRoom(req.sucursalId!, 'pedido:actualizado', { pedidoId: pedido.id, estado: pedido.estado });
        res.json({ pedido: hydratePedido(db, pedido), printJobs });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/pedidos/:id/solicitar-cobro',
    requireAuth,
    requireSucursal,
    requireSuscripcionActiva,
    (req: AuthedRequest, res, next) => {
      try {
        const db = getDb();
        const pedido = db.pedidos.find(
          (p) => p.id === req.params.id && p.sucursalId === req.sucursalId
        );
        if (!pedido) throw new HttpError(404, 'PEDIDO_NO_ENCONTRADO', 'Pedido no encontrado.');
        pedido.estado = 'por_cobrar';
        pedido.updatedAt = new Date().toISOString();
        saveDb();

        emitRoom(req.sucursalId!, 'pedido:actualizado', { pedidoId: pedido.id, estado: 'por_cobrar' });
        res.json(hydratePedido(db, pedido));
      } catch (err) {
        next(err);
      }
    }
  );

  // Cobrar Pedido (efectivo, tarjeta, transferencia, mixto)
  router.post(
    '/pedidos/:id/cobrar',
    requireAuth,
    requireSucursal,
    requireSuscripcionActiva,
    requireRoles(['admin', 'gerente', 'cajero']),
    (req: AuthedRequest, res, next) => {
      try {
        const db = getDb();
        const negocio = db.negocios.find((n) => n.id === req.user!.negocioId);
        const pedido = db.pedidos.find(
          (p) => p.id === req.params.id && p.sucursalId === req.sucursalId
        );
        if (!pedido) throw new HttpError(404, 'PEDIDO_NO_ENCONTRADO', 'Pedido no encontrado.');
        if (pedido.estado === 'pagado') {
          throw new HttpError(409, 'YA_PAGADO', 'Este pedido ya fue cobrado.');
        }

        const turnoAbierto = db.turnosCaja.find(
          (t) => t.sucursalId === req.sucursalId && t.estado === 'abierta'
        );
        if (negocio?.requiereTurnoAbierto && !turnoAbierto) {
          throw new HttpError(
            409,
            'CAJA_CERRADA',
            'Debes abrir un turno de caja antes de registrar cobros.'
          );
        }

        const schema = z.object({
          metodo: z.enum(['efectivo', 'tarjeta', 'transferencia', 'mixto']),
          recibido: z.number().min(0).optional(),
          propina: z.number().min(0).optional(),
          syncId: z.string().optional(),
          detalles: z
            .array(
              z.object({
                metodo: z.enum(['efectivo', 'tarjeta', 'transferencia']),
                monto: z.number().positive(),
              })
            )
            .optional(),
        });
        const body = schema.parse(req.body);

        if (body.metodo === 'mixto') {
          assertFeature(db, req.user!.negocioId, 'pago_mixto');
        }

        if (typeof body.propina === 'number') {
          recalcularPedido(db, pedido, body.propina);
        } else {
          recalcularPedido(db, pedido, pedido.propina);
        }

        const total = pedido.total;
        let recibido: number | null = null;
        let cambio: number | null = null;

        if (body.metodo === 'efectivo') {
          recibido = typeof body.recibido === 'number' ? round2(body.recibido) : total;
          if (recibido < total) {
            throw new HttpError(400, 'MONTO_INSUFICIENTE', 'El monto recibido es menor al total.');
          }
          cambio = round2(recibido - total);
        }

        if (body.metodo === 'mixto') {
          const sumDetalles = round2((body.detalles || []).reduce((s, d) => s + d.monto, 0));
          if (Math.abs(sumDetalles - total) > 0.05) {
            throw new HttpError(
              400,
              'PAGO_MIXTO_DESCUADRADO',
              `La suma de los pagos (${sumDetalles}) no coincide con el total (${total}).`
            );
          }
        }

        const pago: Pago = {
          id: `pago-${uuid().slice(0, 8)}`,
          pedidoId: pedido.id,
          monto: total,
          metodo: body.metodo as MetodoPago,
          recibido,
          cambio,
          usuarioId: req.user!.sub,
          syncId: body.syncId || uuid(),
          createdAt: new Date().toISOString(),
        };
        db.pagos.push(pago);

        if (body.metodo === 'mixto' && body.detalles) {
          for (const det of body.detalles) {
            db.pagoDetalles.push({
              id: `pd-${uuid().slice(0, 8)}`,
              pagoId: pago.id,
              metodo: det.metodo,
              monto: round2(det.monto),
            });
            if (det.metodo === 'efectivo' && turnoAbierto) {
              db.cajaMovimientos.push({
                id: `cm-${uuid().slice(0, 8)}`,
                turnoId: turnoAbierto.id,
                tipo: 'venta_efectivo',
                monto: round2(det.monto),
                referencia: `Pedido #${pedido.id.slice(-6).toUpperCase()} (mixto)`,
                usuarioId: req.user!.sub,
                pagoId: pago.id,
                createdAt: new Date().toISOString(),
              });
            }
          }
        } else if (body.metodo === 'efectivo' && turnoAbierto) {
          db.cajaMovimientos.push({
            id: `cm-${uuid().slice(0, 8)}`,
            turnoId: turnoAbierto.id,
            tipo: 'venta_efectivo',
            monto: total,
            referencia: `Pedido #${pedido.id.slice(-6).toUpperCase()}`,
            usuarioId: req.user!.sub,
            pagoId: pago.id,
            createdAt: new Date().toISOString(),
          });
        }

        // Descuento de stock AL PAGAR
        const items = db.pedidoItems.filter((i) => i.pedidoId === pedido.id);
        for (const item of items) {
          const prod = db.productos.find((p) => p.id === item.productoId);
          if (prod && prod.controlaStock) {
            prod.stockActual = round2(Math.max(0, Number(prod.stockActual) - Number(item.cantidad)));
            db.inventarioMovimientos.push({
              id: `im-${uuid().slice(0, 8)}`,
              sucursalId: req.sucursalId!,
              productoId: prod.id,
              tipo: 'venta',
              cantidad: -Number(item.cantidad),
              pedidoId: pedido.id,
              usuarioId: req.user!.sub,
              motivo: `Venta pedido #${pedido.id.slice(-6).toUpperCase()}`,
              syncId: uuid(),
              createdAt: new Date().toISOString(),
            });
          }
        }

        pedido.estado = 'pagado';
        pedido.updatedAt = new Date().toISOString();
        const printJob = generarTrabajoRecibo(db, pedido, body.metodo, recibido, cambio);
        saveDb();

        emitRoom(req.sucursalId!, 'pedido:pagado', { pedidoId: pedido.id, mesaId: pedido.mesaId });
        emitRoom(req.sucursalId!, 'inventario:actualizado', { sucursalId: req.sucursalId });
        res.json({ pedido: hydratePedido(db, pedido), pago, printJob });
      } catch (err) {
        next(err);
      }
    }
  );

  // Dividir cuenta (por ítems o por monto)
  router.post(
    '/pedidos/:id/dividir',
    requireAuth,
    requireSucursal,
    requireSuscripcionActiva,
    requireRoles(['admin', 'gerente', 'cajero']),
    (req: AuthedRequest, res, next) => {
      try {
        const db = getDb();
        assertFeature(db, req.user!.negocioId, 'dividir_cuenta');
        const original = db.pedidos.find(
          (p) => p.id === req.params.id && p.sucursalId === req.sucursalId
        );
        if (!original) throw new HttpError(404, 'PEDIDO_NO_ENCONTRADO', 'Pedido no encontrado.');
        if (original.estado === 'pagado' || original.estado === 'anulado') {
          throw new HttpError(409, 'PEDIDO_CERRADO', 'No se puede dividir un pedido cerrado.');
        }

        const schema = z.object({
          modo: z.enum(['items', 'monto']),
          itemIds: z.array(z.string()).optional(),
          partes: z.number().int().min(2).max(10).optional(),
        });
        const body = schema.parse(req.body);

        if (body.modo === 'items') {
          const itemIds = body.itemIds || [];
          const itemsToMove = db.pedidoItems.filter(
            (i) => i.pedidoId === original.id && itemIds.includes(i.id)
          );
          const remaining = db.pedidoItems.filter(
            (i) => i.pedidoId === original.id && !itemIds.includes(i.id)
          );
          if (itemsToMove.length === 0 || remaining.length === 0) {
            throw new HttpError(
              400,
              'DIVISION_INVALIDA',
              'Selecciona al menos un ítem y deja al menos uno en la orden original.'
            );
          }

          const nuevoPedido: Pedido = {
            id: `ped-${uuid().slice(0, 8)}`,
            sucursalId: original.sucursalId,
            mesaId: original.mesaId,
            meseroId: original.meseroId,
            origen: original.origen,
            estado: 'por_cobrar',
            subtotal: 0,
            impuesto: 0,
            propina: 0,
            total: 0,
            syncId: uuid(),
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };
          db.pedidos.push(nuevoPedido);
          itemsToMove.forEach((i) => {
            i.pedidoId = nuevoPedido.id;
          });
          recalcularPedido(db, original, 0);
          recalcularPedido(db, nuevoPedido, 0);
          saveDb();

          emitRoom(req.sucursalId!, 'pedido:creado', { pedidoId: nuevoPedido.id, mesaId: nuevoPedido.mesaId });
          emitRoom(req.sucursalId!, 'pedido:actualizado', { pedidoId: original.id, estado: original.estado });
          res.json({
            original: hydratePedido(db, original),
            nuevo: hydratePedido(db, nuevoPedido),
          });
        } else {
          const partes = body.partes || 2;
          const montoParte = round2(original.total / partes);
          res.json({
            modo: 'monto',
            partes,
            montoPorParte: montoParte,
            total: original.total,
            detallesSugeridos: Array.from({ length: partes }, (_, i) => ({
              parte: i + 1,
              monto:
                i === partes - 1
                  ? round2(original.total - montoParte * (partes - 1))
                  : montoParte,
            })),
          });
        }
      } catch (err) {
        next(err);
      }
    }
  );

  // Anular pedido (admin/gerente + motivo obligatorio + devolución de stock)
  router.post(
    '/pedidos/:id/anular',
    requireAuth,
    requireSucursal,
    requireSuscripcionActiva,
    requireRoles(['admin', 'gerente']),
    (req: AuthedRequest, res, next) => {
      try {
        const db = getDb();
        const schema = z.object({ motivo: z.string().min(3, 'El motivo es obligatorio.') });
        const { motivo } = schema.parse(req.body);
        const pedido = db.pedidos.find(
          (p) => p.id === req.params.id && p.sucursalId === req.sucursalId
        );
        if (!pedido) throw new HttpError(404, 'PEDIDO_NO_ENCONTRADO', 'Pedido no encontrado.');
        if (pedido.estado === 'anulado') {
          throw new HttpError(409, 'YA_ANULADO', 'Este pedido ya está anulado.');
        }

        const eraPagado = pedido.estado === 'pagado';
        if (eraPagado) {
          const items = db.pedidoItems.filter((i) => i.pedidoId === pedido.id);
          for (const item of items) {
            const prod = db.productos.find((p) => p.id === item.productoId);
            if (prod && prod.controlaStock) {
              prod.stockActual = round2(Number(prod.stockActual) + Number(item.cantidad));
              db.inventarioMovimientos.push({
                id: `im-${uuid().slice(0, 8)}`,
                sucursalId: req.sucursalId!,
                productoId: prod.id,
                tipo: 'devolucion',
                cantidad: Number(item.cantidad),
                pedidoId: pedido.id,
                usuarioId: req.user!.sub,
                motivo: `Devolución por anulación: ${motivo}`,
                syncId: uuid(),
                createdAt: new Date().toISOString(),
              });
            }
          }
        }

        pedido.estado = 'anulado';
        pedido.updatedAt = new Date().toISOString();

        db.auditorias.push({
          id: `aud-${uuid().slice(0, 8)}`,
          sucursalId: req.sucursalId!,
          usuarioId: req.user!.sub,
          accion: eraPagado ? 'anular_pedido_pagado' : 'anular_pedido',
          entidad: 'pedido',
          entidadId: pedido.id,
          motivo,
          payload: { total: pedido.total, eraPagado },
          createdAt: new Date().toISOString(),
        });

        saveDb();
        emitRoom(req.sucursalId!, 'pedido:actualizado', { pedidoId: pedido.id, estado: 'anulado' });
        if (eraPagado) emitRoom(req.sucursalId!, 'inventario:actualizado', { sucursalId: req.sucursalId });
        res.json(hydratePedido(db, pedido));
      } catch (err) {
        next(err);
      }
    }
  );

  // ==========================================
  // COCINA
  // ==========================================
  router.get('/cocina/cola', requireAuth, requireSucursal, (req: AuthedRequest, res, next) => {
    try {
      const db = getDb();
      assertFeature(db, req.user!.negocioId, 'cocina');
      const pedidos = db.pedidos
        .filter(
          (p) =>
            p.sucursalId === req.sucursalId &&
            ['enviado', 'preparando', 'listo'].includes(p.estado)
        )
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
        .map((p) => hydratePedido(db, p));
      res.json(pedidos);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/pedido-items/:id/estado', requireAuth, requireSucursal, (req: AuthedRequest, res, next) => {
    try {
      const db = getDb();
      const schema = z.object({ estadoItem: z.enum(['enviado', 'preparando', 'listo']) });
      const { estadoItem } = schema.parse(req.body);
      const item = db.pedidoItems.find((i) => i.id === req.params.id);
      if (!item) throw new HttpError(404, 'ITEM_NO_ENCONTRADO', 'Ítem no encontrado.');
      const pedido = db.pedidos.find(
        (p) => p.id === item.pedidoId && p.sucursalId === req.sucursalId
      );
      if (!pedido) throw new HttpError(404, 'PEDIDO_NO_ENCONTRADO', 'Pedido no encontrado.');

      item.estadoItem = estadoItem as EstadoItem;
      const allItems = db.pedidoItems.filter((i) => i.pedidoId === pedido.id);
      if (allItems.every((i) => i.estadoItem === 'listo')) {
        if (pedido.estado !== 'por_cobrar' && pedido.estado !== 'pagado') {
          pedido.estado = 'listo';
        }
      } else if (allItems.some((i) => i.estadoItem === 'preparando' || i.estadoItem === 'listo')) {
        if (pedido.estado === 'enviado') pedido.estado = 'preparando';
      }
      pedido.updatedAt = new Date().toISOString();
      saveDb();

      emitRoom(req.sucursalId!, 'item:actualizado', { pedidoId: pedido.id, itemId: item.id, estadoItem });
      emitRoom(req.sucursalId!, 'pedido:actualizado', { pedidoId: pedido.id, estado: pedido.estado });
      res.json(hydratePedido(db, pedido));
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // CAJA
  // ==========================================
  router.get('/caja/turno-actual', requireAuth, requireSucursal, (req: AuthedRequest, res) => {
    const db = getDb();
    const turno = db.turnosCaja.find(
      (t) => t.sucursalId === req.sucursalId && t.estado === 'abierta'
    );
    if (!turno) return res.json(null);
    const movimientos = db.cajaMovimientos
      .filter((m) => m.turnoId === turno.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const sumTipo = (t: string) =>
      round2(movimientos.filter((m) => m.tipo === t).reduce((s, m) => s + Number(m.monto), 0));

    const montoEsperado = round2(
      Number(turno.montoInicial) +
        sumTipo('venta_efectivo') +
        sumTipo('ingreso') -
        sumTipo('retiro') -
        sumTipo('gasto')
    );

    // Ventas por método durante este turno
    const pagosTurno = db.pagos.filter((p) => {
      const ped = db.pedidos.find((o) => o.id === p.pedidoId);
      return (
        ped &&
        ped.sucursalId === req.sucursalId &&
        new Date(p.createdAt).getTime() >= new Date(turno.abiertoAt).getTime()
      );
    });
    const porMetodo: Record<string, number> = {
      efectivo: 0,
      tarjeta: 0,
      transferencia: 0,
      mixto: 0,
    };
    for (const p of pagosTurno) {
      if (p.metodo === 'mixto') {
        const dets = db.pagoDetalles.filter((d) => d.pagoId === p.id);
        for (const d of dets) porMetodo[d.metodo] = round2((porMetodo[d.metodo] || 0) + Number(d.monto));
      } else {
        porMetodo[p.metodo] = round2((porMetodo[p.metodo] || 0) + Number(p.monto));
      }
    }

    const usuario = db.usuarios.find((u) => u.id === turno.usuarioId);
    res.json({
      ...turno,
      usuarioNombre: usuario?.nombre || 'Usuario',
      montoEsperado,
      movimientos,
      porMetodo,
      totalPagosTurno: round2(pagosTurno.reduce((s, p) => s + Number(p.monto), 0)),
    });
  });

  router.post(
    '/caja/abrir',
    requireAuth,
    requireSucursal,
    requireRoles(['admin', 'gerente', 'cajero']),
    (req: AuthedRequest, res, next) => {
      try {
        const db = getDb();
        const existing = db.turnosCaja.find(
          (t) => t.sucursalId === req.sucursalId && t.estado === 'abierta'
        );
        if (existing) throw new HttpError(409, 'CAJA_YA_ABIERTA', 'Ya existe un turno de caja abierto.');
        const schema = z.object({ montoInicial: z.number().min(0) });
        const { montoInicial } = schema.parse(req.body);
        const turno = {
          id: `turno-${uuid().slice(0, 8)}`,
          sucursalId: req.sucursalId!,
          usuarioId: req.user!.sub,
          estado: 'abierta' as const,
          montoInicial: round2(montoInicial),
          abiertoAt: new Date().toISOString(),
        };
        db.turnosCaja.push(turno);
        saveDb();
        res.status(201).json(turno);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/caja/movimiento',
    requireAuth,
    requireSucursal,
    requireRoles(['admin', 'gerente', 'cajero']),
    (req: AuthedRequest, res, next) => {
      try {
        const db = getDb();
        const turno = db.turnosCaja.find(
          (t) => t.sucursalId === req.sucursalId && t.estado === 'abierta'
        );
        if (!turno) throw new HttpError(409, 'CAJA_CERRADA', 'No hay turno de caja abierto.');
        const schema = z.object({
          tipo: z.enum(['ingreso', 'retiro', 'gasto']),
          monto: z.number().positive(),
          referencia: z.string().min(2).max(200),
        });
        const body = schema.parse(req.body);
        const mov = {
          id: `cm-${uuid().slice(0, 8)}`,
          turnoId: turno.id,
          tipo: body.tipo,
          monto: round2(body.monto),
          referencia: body.referencia,
          usuarioId: req.user!.sub,
          createdAt: new Date().toISOString(),
        };
        db.cajaMovimientos.push(mov);
        saveDb();
        res.status(201).json(mov);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/caja/cerrar',
    requireAuth,
    requireSucursal,
    requireRoles(['admin', 'gerente', 'cajero']),
    (req: AuthedRequest, res, next) => {
      try {
        const db = getDb();
        const turno = db.turnosCaja.find(
          (t) => t.sucursalId === req.sucursalId && t.estado === 'abierta'
        );
        if (!turno) throw new HttpError(409, 'CAJA_CERRADA', 'No hay turno de caja abierto.');
        const schema = z.object({ montoContado: z.number().min(0) });
        const { montoContado } = schema.parse(req.body);
        const movs = db.cajaMovimientos.filter((m) => m.turnoId === turno.id);
        const sumTipo = (t: string) =>
          round2(movs.filter((m) => m.tipo === t).reduce((s, m) => s + Number(m.monto), 0));
        const montoEsperado = round2(
          Number(turno.montoInicial) +
            sumTipo('venta_efectivo') +
            sumTipo('ingreso') -
            sumTipo('retiro') -
            sumTipo('gasto')
        );
        turno.estado = 'cerrada';
        turno.montoEsperado = montoEsperado;
        turno.montoContado = round2(montoContado);
        turno.diferencia = round2(montoContado - montoEsperado);
        turno.cerradoAt = new Date().toISOString();
        saveDb();
        res.json(turno);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/caja/historial', requireAuth, requireSucursal, (req: AuthedRequest, res) => {
    const db = getDb();
    const turnos = db.turnosCaja
      .filter((t) => t.sucursalId === req.sucursalId)
      .sort((a, b) => new Date(b.abiertoAt).getTime() - new Date(a.abiertoAt).getTime())
      .map((t) => ({
        ...t,
        usuarioNombre: db.usuarios.find((u) => u.id === t.usuarioId)?.nombre || 'Usuario',
      }));
    res.json(turnos);
  });

  // ==========================================
  // INVENTARIO
  // ==========================================
  router.get('/inventario', requireAuth, requireSucursal, (req: AuthedRequest, res, next) => {
    try {
      const db = getDb();
      assertFeature(db, req.user!.negocioId, 'inventario');
      const productos = db.productos
        .filter((p) => p.negocioId === req.user!.negocioId)
        .map((p) => ({
          ...p,
          categoriaNombre: db.categorias.find((c) => c.id === p.categoriaId)?.nombre || 'General',
          bajoStock: p.controlaStock && Number(p.stockActual) <= Number(p.stockMinimo),
        }));
      res.json(productos);
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/inventario/ajuste',
    requireAuth,
    requireSucursal,
    requireRoles(['admin', 'gerente']),
    (req: AuthedRequest, res, next) => {
      try {
        const db = getDb();
        assertFeature(db, req.user!.negocioId, 'inventario');
        const schema = z.object({
          productoId: z.string(),
          tipo: z.enum(['ajuste', 'compra', 'merma', 'devolucion']),
          cantidad: z.number(),
          motivo: z.string().min(2),
        });
        const body = schema.parse(req.body);
        const prod = db.productos.find(
          (p) => p.id === body.productoId && p.negocioId === req.user!.negocioId
        );
        if (!prod) throw new HttpError(404, 'PRODUCTO_NO_ENCONTRADO', 'Producto no encontrado.');
        prod.controlaStock = true;
        const delta = body.tipo === 'merma' ? -Math.abs(body.cantidad) : body.cantidad;
        prod.stockActual = round2(Math.max(0, Number(prod.stockActual) + delta));
        const mov = {
          id: `im-${uuid().slice(0, 8)}`,
          sucursalId: req.sucursalId!,
          productoId: prod.id,
          tipo: body.tipo,
          cantidad: round2(delta),
          usuarioId: req.user!.sub,
          motivo: body.motivo,
          syncId: uuid(),
          createdAt: new Date().toISOString(),
        };
        db.inventarioMovimientos.push(mov);
        saveDb();
        emitRoom(req.sucursalId!, 'inventario:actualizado', { productoId: prod.id, stockActual: prod.stockActual });
        res.status(201).json({ producto: prod, movimiento: mov });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/inventario/movimientos', requireAuth, requireSucursal, (req: AuthedRequest, res, next) => {
    try {
      const db = getDb();
      assertFeature(db, req.user!.negocioId, 'inventario');
      const movs = db.inventarioMovimientos
        .filter((m) => m.sucursalId === req.sucursalId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 100)
        .map((m) => ({
          ...m,
          productoNombre: db.productos.find((p) => p.id === m.productoId)?.nombre || 'Producto',
          usuarioNombre: m.usuarioId ? db.usuarios.find((u) => u.id === m.usuarioId)?.nombre : 'Sistema',
        }));
      res.json(movs);
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // SYNC OFFLINE-FIRST
  // ==========================================
  const DEPENDENCY_ORDER: Record<string, number> = {
    pedido: 1,
    pedido_item: 2,
    pago: 3,
    inventario_mov: 4,
  };

  router.post('/sync/batch', requireAuth, requireSucursal, (req: AuthedRequest, res, next) => {
    try {
      const db = getDb();
      const items = Array.isArray(req.body?.items) ? req.body.items : [];
      const sorted = [...items].sort(
        (a, b) => (DEPENDENCY_ORDER[a.entidad] || 99) - (DEPENDENCY_ORDER[b.entidad] || 99)
      );

      const resultados: { syncId: string; resultado: 'ok' | 'duplicado' | 'error'; error?: string }[] = [];

      for (const op of sorted) {
        const { syncId, entidad, operacion, payload, deviceId } = op;
        if (!syncId || !entidad) continue;

        try {
          if (entidad === 'pedido') {
            const exists = db.pedidos.find((p) => p.syncId === syncId);
            if (exists) {
              resultados.push({ syncId, resultado: 'duplicado' });
              continue;
            }
            const newPed: Pedido = {
              id: payload.id || `ped-${uuid().slice(0, 8)}`,
              sucursalId: req.sucursalId!,
              mesaId: payload.mesaId,
              meseroId: payload.meseroId || req.user!.sub,
              origen: payload.origen || 'mesero',
              estado: payload.estado || 'enviado',
              subtotal: round2(payload.subtotal || 0),
              impuesto: round2(payload.impuesto || 0),
              propina: round2(payload.propina || 0),
              total: round2(payload.total || 0),
              syncId,
              deviceId: deviceId || null,
              createdAt: payload.createdAt || new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };
            db.pedidos.push(newPed);
            emitRoom(req.sucursalId!, 'pedido:creado', { pedidoId: newPed.id, mesaId: newPed.mesaId });
            resultados.push({ syncId, resultado: 'ok' });
          } else if (entidad === 'pedido_item') {
            const exists = db.pedidoItems.find((i) => i.syncId === syncId);
            if (exists) {
              resultados.push({ syncId, resultado: 'duplicado' });
              continue;
            }
            db.pedidoItems.push({
              id: payload.id || `pi-${uuid().slice(0, 8)}`,
              pedidoId: payload.pedidoId,
              productoId: payload.productoId,
              nombreSnapshot: payload.nombreSnapshot,
              precioSnapshot: round2(payload.precioSnapshot || 0),
              cantidad: Number(payload.cantidad || 1),
              modificadoresJson: payload.modificadoresJson || [],
              notas: payload.notas || null,
              estadoItem: payload.estadoItem || 'enviado',
              enviadoCocina: Boolean(payload.enviadoCocina),
              syncId,
            });
            resultados.push({ syncId, resultado: 'ok' });
          } else if (entidad === 'pago') {
            const exists = db.pagos.find((p) => p.syncId === syncId);
            if (exists) {
              resultados.push({ syncId, resultado: 'duplicado' });
              continue;
            }
            const pago: Pago = {
              id: payload.id || `pago-${uuid().slice(0, 8)}`,
              pedidoId: payload.pedidoId,
              monto: round2(payload.monto || 0),
              metodo: payload.metodo || 'efectivo',
              recibido: payload.recibido ?? null,
              cambio: payload.cambio ?? null,
              usuarioId: req.user!.sub,
              syncId,
              createdAt: payload.createdAt || new Date().toISOString(),
            };
            db.pagos.push(pago);
            const ped = db.pedidos.find((p) => p.id === payload.pedidoId);
            if (ped) ped.estado = 'pagado';
            resultados.push({ syncId, resultado: 'ok' });
          } else if (entidad === 'inventario_mov') {
            const exists = db.inventarioMovimientos.find((m) => m.syncId === syncId);
            if (exists) {
              resultados.push({ syncId, resultado: 'duplicado' });
              continue;
            }
            const prod = db.productos.find((p) => p.id === payload.productoId);
            if (prod && prod.controlaStock) {
              prod.stockActual = round2(Math.max(0, Number(prod.stockActual) + Number(payload.cantidad || 0)));
            }
            db.inventarioMovimientos.push({
              id: `im-${uuid().slice(0, 8)}`,
              sucursalId: req.sucursalId!,
              productoId: payload.productoId,
              tipo: payload.tipo || 'venta',
              cantidad: round2(payload.cantidad || 0),
              pedidoId: payload.pedidoId || null,
              usuarioId: req.user!.sub,
              motivo: payload.motivo || 'Sincronizado offline',
              syncId,
              createdAt: payload.createdAt || new Date().toISOString(),
            });
            resultados.push({ syncId, resultado: 'ok' });
          }

          db.syncLogs.push({
            id: uuid(),
            sucursalId: req.sucursalId!,
            deviceId: deviceId || null,
            entidad,
            syncId,
            operacion: operacion || 'create',
            payload,
            resultado: resultados[resultados.length - 1]?.resultado || 'ok',
            createdAt: new Date().toISOString(),
          });
        } catch (err) {
          resultados.push({
            syncId,
            resultado: 'error',
            error: err instanceof Error ? err.message : 'Error',
          });
        }
      }

      saveDb();
      res.json({ resultados });
    } catch (err) {
      next(err);
    }
  });

  router.get('/sync/pull', requireAuth, requireSucursal, (req: AuthedRequest, res) => {
    const db = getDb();
    const since = typeof req.query.since === 'string' ? new Date(req.query.since).getTime() : 0;
    const pedidos = db.pedidos
      .filter(
        (p) =>
          p.sucursalId === req.sucursalId &&
          new Date(p.updatedAt).getTime() >= since
      )
      .map((p) => hydratePedido(db, p));
    const mesas = db.mesas.filter((m) => m.sucursalId === req.sucursalId);
    const productos = db.productos.filter((p) => p.negocioId === req.user!.negocioId);
    res.json({ timestamp: new Date().toISOString(), pedidos, mesas, productos });
  });

  // Reference check to avoid unused import warnings
  void assertLimite;

  return router;
}
