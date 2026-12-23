import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Redirect, router, Stack, useSegments, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { useFonts, AnekDevanagari_400Regular, AnekDevanagari_500Medium, AnekDevanagari_600SemiBold, AnekDevanagari_700Bold, AnekDevanagari_800ExtraBold } from '@expo-google-fonts/anek-devanagari';
import { persistOptions, queryClient } from '../lib/cache';
import { reportCrash, startCrashReports } from '../lib/crash';
import { SessionProvider, useSession } from '../lib/session';
import { getPref } from '../lib/storage';
import { ONBOARDED, onOnboarded } from '../features/onboarding/Welcome';

SplashScreen.preventAutoHideAsync().catch(() => undefined);
startCrashReports().catch(() => undefined);

/*
 * Shown instead of a blank screen if a screen crashes. Plain colours and the system font on purpose: the theme,
 * fonts or session may be what failed. Nothing typed into a bill is lost: drafts are kept on the phone.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => { reportCrash(error); }, [error]);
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
  const { status, colors, scheme, fresh } = useSession();
  const segments = useSegments();
  const inAuth = segments[0] === '(auth)';
  const onReady = (segments as string[])[1] === 'ready';
  const onWelcome = (segments as string[])[1] === 'welcome';
  // First open on this phone shows the welcome pages before sign-in; null while the flag is being read.
  const [onboarded, setOnboarded] = useState<boolean | null>(null);
  useEffect(() => {
    getPref(ONBOARDED).then(v => setOnboarded(!!v)).catch(() => setOnboarded(true));
    return onOnboarded(() => setOnboarded(true));
  }, []);
  // A company created on this phone gets one welcome screen (ready) before Home. This moves there with the
  // navigator still mounted: a <Redirect> below replaces the navigator, which resets it to the first screen.
  const toReady = status === 'signed-in' && inAuth && fresh && !onReady;
  useEffect(() => { if (toReady) router.replace('/ready'); }, [toReady]);
  const starting = status === 'starting' || onboarded === null;
  useEffect(() => { if (!starting) SplashScreen.hideAsync().catch(() => undefined); }, [starting]);
  if (starting) return <View style={{ flex: 1, backgroundColor: colors.paper }}/>;
  if (status === 'signed-out' && !onboarded && !onWelcome) return <Redirect href="/welcome"/>;
  if (status === 'signed-out' && (!inAuth || onReady)) return <Redirect href="/sign-in"/>;
  if (status === 'signed-in' && inAuth && !fresh) return <Redirect href="/"/>;
  return <View style={{ flex: 1, backgroundColor: colors.paper }}><StatusBar style={scheme === 'dark' ? 'light' : 'dark'}/>{children}</View>;
}

export default function RootLayout() {
  const [loaded] = useFonts({
    AnekDevanagari_400Regular, AnekDevanagari_500Medium, AnekDevanagari_600SemiBold, AnekDevanagari_700Bold, AnekDevanagari_800ExtraBold,
  });
  if (!loaded) return null;
  return <SafeAreaProvider>
    <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
      <SessionProvider>
        <Gate><Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }}/></Gate>
      </SessionProvider>
    </PersistQueryClientProvider>
  </SafeAreaProvider>;
}
