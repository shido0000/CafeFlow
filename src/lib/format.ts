import { format, formatDistanceToNow } from 'date-fns';
import { es } from 'date-fns/locale';

export function formatMoney(amount: number | string | null | undefined, currency = 'USD'): string {
  const num = Number(amount ?? 0);
  try {
    return new Intl.NumberFormat('es-ES', {
      style: 'currency',
      currency: currency || 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Number.isFinite(num) ? num : 0);
  } catch {
    return `${currency} ${num.toFixed(2)}`;
  }
}

export function formatDateTime(isoStr?: string | null): string {
  if (!isoStr) return '-';
  try {
    return format(new Date(isoStr), "d MMM yyyy, HH:mm", { locale: es });
  } catch {
    return isoStr;
  }
}

export function formatDateShort(isoStr?: string | null): string {
  if (!isoStr) return '-';
  try {
    return format(new Date(isoStr), 'd MMM yyyy', { locale: es });
  } catch {
    return isoStr;
  }
}

export function formatRelative(isoStr?: string | null): string {
  if (!isoStr) return '-';
  try {
    return formatDistanceToNow(new Date(isoStr), { addSuffix: true, locale: es });
  } catch {
    return '-';
  }
}

export const ESTADO_PEDIDO_LABEL: Record<string, string> = {
  abierto: 'Abierto',
  enviado: 'Enviado',
  preparando: 'Preparando',
  listo: 'Listo',
  por_cobrar: 'Por cobrar',
  pagado: 'Pagado',
  anulado: 'Anulado',
};

export const ESTADO_ITEM_LABEL: Record<string, string> = {
  enviado: 'Enviado',
  preparando: 'Preparando',
  listo: 'Listo',
};

export const ROL_LABEL: Record<string, string> = {
  admin: 'Administrador',
  gerente: 'Gerente',
  cajero: 'Cajero',
  mesero: 'Mesero',
  cocina: 'Cocina',
};

export const ACCENT_PRESETS: { name: string; color: string; hover: string; soft: string; border: string }[] = [
  { name: 'Teal', color: '#0f766e', hover: '#115e59', soft: '#f0fdfa', border: '#99f6e4' },
  { name: 'Cobalto', color: '#1d4ed8', hover: '#1e40af', soft: '#eff6ff', border: '#bfdbfe' },
  { name: 'Pizarra', color: '#334155', hover: '#1e293b', soft: '#f1f5f9', border: '#cbd5e1' },
  { name: 'Ámbar', color: '#b45309', hover: '#92400e', soft: '#fffbeb', border: '#fde68a' },
  { name: 'Burdeos', color: '#9f1239', hover: '#881337', soft: '#fff1f2', border: '#fecdd3' },
  { name: 'Esmeralda', color: '#047857', hover: '#065f46', soft: '#ecfdf5', border: '#a7f3d0' },
];

export function applyAccentTheme(hex?: string) {
  if (typeof document === 'undefined') return;
  const preset = ACCENT_PRESETS.find((p) => p.color.toLowerCase() === (hex || '#0f766e').toLowerCase()) || ACCENT_PRESETS[0];
  const root = document.documentElement;
  root.style.setProperty('--accent', preset.color);
  root.style.setProperty('--accent-hover', preset.hover);
  root.style.setProperty('--accent-soft', preset.soft);
  root.style.setProperty('--accent-border', preset.border);
  root.style.setProperty('--accent-text', preset.color);
}
