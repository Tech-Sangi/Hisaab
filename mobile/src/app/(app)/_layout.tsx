import { Stack } from 'expo-router';
import { useStackOptions } from '../../ui/nav';
import { useLiveSync } from '../../lib/session';
import { Offline } from '../../ui/Offline';
import { useOutboxSender } from '../../features/outbox/useOutbox';
import { useMorningReminder } from '../../features/reminders/morning';

/* Everything behind sign-in. Live sync and sending bills made offline run here, once, for every screen. */
export default function AppLayout() {
  useLiveSync();
  useOutboxSender();
  useMorningReminder();
  return <>
    <Offline/>
    <Stack screenOptions={useStackOptions()}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }}/>
    </Stack>
  </>;
}
