import { useEffect, type ReactNode } from 'react';
import { View } from 'react-native';
import { Redirect, Stack, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts, PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans';
import { AnekDevanagari_400Regular, AnekDevanagari_500Medium, AnekDevanagari_600SemiBold, AnekDevanagari_700Bold, AnekDevanagari_800ExtraBold } from '@expo-google-fonts/anek-devanagari';
import { ApiError } from '../lib/api';
import { SessionProvider, useSession } from '../lib/session';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

const client = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, gcTime: 30 * 60_000, retry: (n, e) => !(e instanceof ApiError && [0, 401, 403, 404, 422].includes(e.status)) && n < 2, refetchOnWindowFocus: false },
    mutations: { retry: false },
  },
});

function Gate({ children }: { children: ReactNode }) {
  const { status, colors, scheme } = useSession();
  const segments = useSegments();
  const inAuth = segments[0] === '(auth)';
  useEffect(() => { if (status !== 'starting') SplashScreen.hideAsync().catch(() => undefined); }, [status]);
  if (status === 'starting') return <View style={{ flex: 1, backgroundColor: colors.paper }}/>;
  if (status === 'signed-out' && !inAuth) return <Redirect href="/sign-in"/>;
  if (status === 'signed-in' && inAuth) return <Redirect href="/"/>;
  return <View style={{ flex: 1, backgroundColor: colors.paper }}><StatusBar style={scheme === 'dark' ? 'light' : 'dark'}/>{children}</View>;
}

export default function RootLayout() {
  const [loaded] = useFonts({
    PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold,
    AnekDevanagari_400Regular, AnekDevanagari_500Medium, AnekDevanagari_600SemiBold, AnekDevanagari_700Bold, AnekDevanagari_800ExtraBold,
  });
  if (!loaded) return null;
  return <SafeAreaProvider>
    <QueryClientProvider client={client}>
      <SessionProvider>
        <Gate><Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }}/></Gate>
      </SessionProvider>
    </QueryClientProvider>
  </SafeAreaProvider>;
}
