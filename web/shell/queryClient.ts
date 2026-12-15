import { QueryClient } from '@tanstack/react-query';
import { ApiError } from '../api';

// One cache for the whole app. Signing out clears it, so the next person never sees the last one's data.
export const client = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 15 * 60_000,
      placeholderData: (previous: unknown) => previous,
      retry: (count, error) => !(error instanceof ApiError && [401, 403, 404].includes(error.status)) && count < 2,
      refetchOnWindowFocus: false,
    },
    mutations: { retry: false },
  },
});
