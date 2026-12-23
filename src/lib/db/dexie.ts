import Dexie, { type Table } from 'dexie';
import type { Pedido, PedidoItem, Pago, Mesa, Producto, Categoria } from '../../types/cafeflow.ts';

export type SyncEntidad = 'pedido' | 'pedido_item' | 'pago' | 'inventario_mov';
export type SyncOperacion = 'create' | 'update' | 'delete';
export type SyncEstado = 'pendiente' | 'enviando' | 'conflicto' | 'error';

export interface SyncQueueItem {
  id?: number;
  syncId: string;
  entidad: SyncEntidad;
  operacion: SyncOperacion;
  payload: Record<string, unknown>;
  deviceId: string;
  intentos: number;
  estado: SyncEstado;
  createdAt: string;
  lastAttemptAt?: string;
  error?: string;
}

export interface CatalogoCacheItem {
  key: string;
  categorias: Categoria[];
  productos: Producto[];
  updatedAt: string;
}

export interface MesasCacheItem {
  key: string;
  mesas: Mesa[];
  updatedAt: string;
}

class CafeFlowDB extends Dexie {
  syncQueue!: Table<SyncQueueItem, number>;
  pedidos!: Table<Pedido, string>;
  pedidoItems!: Table<PedidoItem, string>;
  pagos!: Table<Pago, string>;
  inventario!: Table<Producto, string>;
  catalogoCache!: Table<CatalogoCacheItem, string>;
  mesasCache!: Table<MesasCacheItem, string>;

  constructor() {
    super('cafeflow_offline_db');
    this.version(1).stores({
      syncQueue: '++id, syncId, entidad, estado, createdAt',
      pedidos: 'id, sucursalId, mesaId, estado, syncId',
      pedidoItems: 'id, pedidoId, productoId, syncId',
      pagos: 'id, pedidoId, syncId',
      inventario: 'id, negocioId',
      catalogoCache: 'key',
      mesasCache: 'key',
    });
  }
}

export const offlineDb = new CafeFlowDB();

export function getDeviceId(): string {
  const key = 'cafeflow_device_id';
  let id = localStorage.getItem(key);
  if (!id) {
    id = crypto.randomUUID ? crypto.randomUUID() : `dev-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem(key, id);
  }
  return id;
}

export async function enqueueSync(
  entidad: SyncEntidad,
  operacion: SyncOperacion,
  payload: Record<string, unknown>,
  syncId?: string
): Promise<string> {
  const sid = syncId || (crypto.randomUUID ? crypto.randomUUID() : `sync-${Date.now()}`);
  await offlineDb.syncQueue.add({
    syncId: sid,
    entidad,
    operacion,
    payload,
    deviceId: getDeviceId(),
    intentos: 0,
    estado: 'pendiente',
    createdAt: new Date().toISOString(),
  });
  return sid;
}
