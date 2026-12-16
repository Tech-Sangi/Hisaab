import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient } from '@tanstack/react-query';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import Constants from 'expo-constants';
import { ApiError } from './api';

/*
 * The last data the app loaded is kept on the phone, so the app opens without internet and a sale can
 * still be written from the products and customers it already knows. It is a copy for reading only: the
 * server is the record, and everything refetches as soon as the phone is back online. Signing out or
 * deleting the account removes it.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, gcTime: 7 * 24 * 60 * 60_000, retry: (n, e) => !(e instanceof ApiError && [0, 401, 403, 404, 422].includes(e.status)) && n < 2, refetchOnWindowFocus: false },
    mutations: { retry: false },
  },
});

export const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: 'hisaab.cache.v1', throttleTime: 2000 });

export const persistOptions = {
  persister,
  maxAge: 7 * 24 * 60 * 60_000,
  // A new app version may read data differently; start clean rather than misread an old copy.
  buster: String(Constants.expoConfig?.version || '1'),
  dehydrateOptions: { shouldDehydrateQuery: (q: { state: { status: string } }) => q.state.status === 'success' },
};

export function forgetSavedData() {
  return persister.removeClient();
}
