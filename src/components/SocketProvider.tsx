import { useEffect, useRef } from 'react';
import { io, type Socket } from 'socket.io-client';
import { useAppStore } from '../store/useAppStore.ts';
import { startSyncWorker, stopSyncWorker } from '../lib/sync/worker.ts';

export function SocketProvider({ children }: { children: React.ReactNode }) {
  const sucursalActivaId = useAppStore((s) => s.sucursalActivaId);
  const bumpSyncEvent = useAppStore((s) => s.bumpSyncEvent);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    startSyncWorker();
    const socket = io({ transports: ['websocket', 'polling'] });
    socketRef.current = socket;

    const refresh = () => bumpSyncEvent();
    socket.on('pedido:creado', refresh);
    socket.on('pedido:actualizado', refresh);
    socket.on('pedido:pagado', refresh);
    socket.on('item:creado', refresh);
    socket.on('item:actualizado', refresh);
    socket.on('inventario:actualizado', refresh);

    return () => {
      stopSyncWorker();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [bumpSyncEvent]);

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket || !sucursalActivaId) return;
    socket.emit('join:sucursal', sucursalActivaId);
    return () => {
      socket.emit('leave:sucursal', sucursalActivaId);
    };
  }, [sucursalActivaId]);

  return <>{children}</>;
}
