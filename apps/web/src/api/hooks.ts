import type {
  BatchDto,
  CreateInspectionBody,
  DashboardDto,
  InspectionDto,
  ListInspectionsQuery,
  PageDto,
  PredictionDto,
} from '@qi/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './client';

export const useBatches = () =>
  useQuery({
    queryKey: ['batches'],
    queryFn: () => apiFetch<BatchDto[]>('/api/batches'),
    staleTime: Infinity, // seeded, never change at runtime
  });

export const useCreatePrediction = () =>
  useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append('image', file);
      return apiFetch<PredictionDto>('/api/predictions', { method: 'POST', body: form });
    },
  });

export const useCreateInspection = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateInspectionBody) =>
      apiFetch<InspectionDto>('/api/inspections', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => {
      // The list and the KPIs both changed.
      void queryClient.invalidateQueries({ queryKey: ['inspections'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
};

export const useInspections = (query: Partial<ListInspectionsQuery>) =>
  useQuery({
    queryKey: ['inspections', query],
    queryFn: () => apiFetch<PageDto<InspectionDto>>(`/api/inspections?${toSearch(query)}`),
    placeholderData: keepPreviousData, // no flicker while paging/filtering
  });

export const useDashboard = (batchId: string | undefined) =>
  useQuery({
    queryKey: ['dashboard', batchId ?? 'all'],
    queryFn: () => apiFetch<DashboardDto>(`/api/dashboard?${toSearch({ batchId })}`),
  });

function toSearch(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  return search.toString();
}
