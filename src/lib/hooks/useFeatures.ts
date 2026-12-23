import { useAppStore } from '../../store/useAppStore.ts';
import type { FeatureKey, LimiteKey } from '../../types/cafeflow.ts';

export function useSuscripcionActual() {
  return useAppStore((s) => s.session?.suscripcion ?? null);
}

export function useFeatures() {
  const sub = useSuscripcionActual();
  const hasFeature = (key: FeatureKey): boolean => {
    if (!sub?.plan?.featuresJson) return false;
    return Boolean(sub.plan.featuresJson[key]);
  };
  const getLimit = (key: LimiteKey): number | null => {
    if (!sub?.plan?.limitesJson) return null;
    return sub.plan.limitesJson[key] ?? null;
  };
  return { hasFeature, getLimit, suscripcion: sub };
}
