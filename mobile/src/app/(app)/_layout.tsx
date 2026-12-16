import { Stack } from 'expo-router';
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
    <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }}/>
  </>;
}
