import type { StoreProfile } from '@coverpin/shared';
import type { ProjectListParams } from '@/services/coverpin.service';

/** Centralised query keys so invalidation is consistent. */
export const queryKeys = {
  cities: ['cities'] as const,
  rules: (cityCode?: string) => ['rules', cityCode ?? 'all'] as const,
  evaluation: (profile: StoreProfile | null) => ['evaluation', profile] as const,
  dashboard: ['dashboard'] as const,
  projects: {
    all: ['projects'] as const,
    list: (params: ProjectListParams) => ['projects', 'list', params] as const,
    detail: (id: string) => ['projects', 'detail', id] as const,
    schedule: (id: string) => ['projects', 'schedule', id] as const,
    history: (id: string, ppId: string) => ['projects', 'history', id, ppId] as const,
  },
};
