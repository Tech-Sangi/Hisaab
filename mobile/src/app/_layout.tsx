import { useEffect, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Redirect, Stack, useSegments, type ErrorBoundaryProps } from 'expo-router';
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

/*
 * Shown instead of a blank screen if a screen crashes. Plain colours and the system font on purpose: the theme,
 * fonts or session may be what failed. Nothing typed into a bill is lost: drafts are kept on the phone.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return <View style={{ flex: 1, backgroundColor: '#f2f6f0', justifyContent: 'center', padding: 24, gap: 12 }}>
    <Text accessibilityRole="header" style={{ fontSize: 22, fontWeight: '800', color: '#0f2a1e' }}>This screen stopped working</Text>
    <Text style={{ fontSize: 16, lineHeight: 22, color: '#38503f' }}>Your books are safe on the server, and a bill you were writing is kept on this phone. Try again, and if it keeps happening, restart the app.</Text>
    <Text selectable style={{ fontSize: 12, color: '#62786b' }}>{error.message}</Text>
    <Pressable accessibilityRole="button" onPress={retry} style={({ pressed }) => ({ marginTop: 8, minHeight: 52, borderRadius: 14, backgroundColor: pressed ? '#144a31' : '#1b5e3f', alignItems: 'center', justifyContent: 'center' })}>
      <Text style={{ fontSize: 16, fontWeight: '700', color: '#ffffff' }}>Try again</Text>
    </Pressable>
  </View>;
}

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
