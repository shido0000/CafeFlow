import { create } from 'zustand';
import type {
  AuthSession,
  SuperAuthSession,
  Negocio,
  Sucursal,
  Suscripcion,
  PrintJob,
} from '../types/cafeflow.ts';
import { applyAccentTheme } from '../lib/format.ts';

interface AppState {
  // Business Auth (in-memory for XSS safety)
  session: AuthSession | null;
  sucursalActivaId: string | null;
  // Super Admin Auth (in-memory)
  superSession: SuperAuthSession | null;
  // Impersonation backup
  impersonationReturnSession: SuperAuthSession | null;
  // Sync state
  isOnline: boolean;
  pendingSyncCount: number;
  isSyncing: boolean;
  lastSyncEventAt: number;
  // Thermal printer preview queue
  printModalJobs: PrintJob[] | null;

  // Actions
  setSession: (session: AuthSession | null) => void;
  updateNegocio: (negocio: Negocio) => void;
  updateSuscripcion: (suscripcion: Suscripcion | null) => void;
  updateSucursales: (sucursales: Sucursal[]) => void;
  setSucursalActiva: (id: string) => void;
  logout: () => void;

  setSuperSession: (session: SuperAuthSession | null) => void;
  startImpersonation: (authSession: AuthSession) => void;
  exitImpersonation: () => SuperAuthSession | null;
  superLogout: () => void;

  setOnline: (online: boolean) => void;
  setSyncStatus: (pendingCount: number, isSyncing: boolean) => void;
  bumpSyncEvent: () => void;

  showPrintPreview: (jobs: PrintJob[]) => void;
  closePrintPreview: () => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  session: null,
  sucursalActivaId: null,
  superSession: null,
  impersonationReturnSession: null,
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  pendingSyncCount: 0,
  isSyncing: false,
  lastSyncEventAt: 0,
  printModalJobs: null,

  setSession: (session) => {
    if (session?.negocio?.configJson?.acento) {
      applyAccentTheme(session.negocio.configJson.acento);
    }
    const defaultSucId = session?.sucursales?.[0]?.id || null;
    if (defaultSucId) localStorage.setItem('cafeflow_last_sucursal', defaultSucId);
    set({ session, sucursalActivaId: defaultSucId });
  },

  updateNegocio: (negocio) => {
    if (negocio?.configJson?.acento) applyAccentTheme(negocio.configJson.acento);
    const cur = get().session;
    if (cur) set({ session: { ...cur, negocio } });
  },

  updateSuscripcion: (suscripcion) => {
    const cur = get().session;
    if (cur) set({ session: { ...cur, suscripcion } });
  },

  updateSucursales: (sucursales) => {
    const cur = get().session;
    if (cur) set({ session: { ...cur, sucursales } });
  },

  setSucursalActiva: (id) => {
    localStorage.setItem('cafeflow_last_sucursal', id);
    set({ sucursalActivaId: id });
  },

  logout: () => {
    applyAccentTheme('#0f766e');
    set({ session: null, sucursalActivaId: null });
  },

  setSuperSession: (superSession) => set({ superSession }),

  startImpersonation: (authSession) => {
    const curSuper = get().superSession;
    if (authSession.negocio?.configJson?.acento) {
      applyAccentTheme(authSession.negocio.configJson.acento);
    }
    set({
      impersonationReturnSession: curSuper,
      session: authSession,
      sucursalActivaId: authSession.sucursales?.[0]?.id || null,
    });
  },

  exitImpersonation: () => {
    const prevSuper = get().impersonationReturnSession;
    applyAccentTheme('#0f766e');
    set({
      session: null,
      sucursalActivaId: null,
      superSession: prevSuper,
      impersonationReturnSession: null,
    });
    return prevSuper;
  },

  superLogout: () => set({ superSession: null, impersonationReturnSession: null }),

  setOnline: (isOnline) => set({ isOnline }),
  setSyncStatus: (pendingSyncCount, isSyncing) => set({ pendingSyncCount, isSyncing }),
  bumpSyncEvent: () => set({ lastSyncEventAt: Date.now() }),

  showPrintPreview: (jobs) => {
    if (!jobs || jobs.length === 0) return;
    set({ printModalJobs: jobs });
  },
  closePrintPreview: () => set({ printModalJobs: null }),
}));
