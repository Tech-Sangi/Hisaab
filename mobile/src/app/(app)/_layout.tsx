import { Stack } from 'expo-router';
import { useLiveSync } from '../../lib/session';
import { Offline } from '../../ui/Offline';

/* Everything behind sign-in. Live sync runs here, once, for every screen. */
export default function AppLayout() {
  useLiveSync();
  return <>
    <Offline/>
    <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }}/>
  </>;
}
