'use client';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { StoreProfile } from '@coverpin/shared';
import { coverpinApi } from '@/services/coverpin.service';
import { queryKeys } from './query-keys';

export function useCities() {
  return useQuery({
    queryKey: queryKeys.cities,
    queryFn: coverpinApi.cities,
    staleTime: 5 * 60_000,
  });
}

export function useRules(cityCode?: string) {
  return useQuery({
    queryKey: queryKeys.rules(cityCode),
    queryFn: () => coverpinApi.rules(cityCode),
  });
}

/** Live checklist preview; disabled until the profile is complete and valid. */
export function useEvaluation(profile: StoreProfile | null) {
  return useQuery({
    queryKey: queryKeys.evaluation(profile),
    queryFn: () => coverpinApi.evaluate(profile!),
    enabled: profile !== null,
    placeholderData: keepPreviousData,
    retry: false,
  });
}
