import { Stack } from 'expo-router';
import { useStackOptions } from '../../ui/nav';
import { useLiveSync } from '../../lib/session';
import { Offline } from '../../ui/Offline';
import { useOutboxSender } from '../../features/outbox/useOutbox';
import { useMorningReminder } from '../../features/reminders/morning';
import { useUpdateChecks } from '../../features/updates/updates';

/* Everything behind sign-in. Live sync, sending bills made offline and update checks run here, once, for every screen. */
export default function AppLayout() {
  useLiveSync();
  useOutboxSender();
  useMorningReminder();
  useUpdateChecks();
  return <>
    <Offline/>
    <Stack screenOptions={useStackOptions()}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }}/>
    </Stack>
  </>;
}
