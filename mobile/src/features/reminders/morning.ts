import { useEffect } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { usePhonePref } from '../../lib/prefs';
import { useApp } from '../../lib/session';
import { useNotices } from '../home/notices';

/*
 * A morning reminder at 9:00, made on the phone itself: no push server, no Firebase, nothing leaves the
 * phone. It is off until the person turns it on (Settings › This phone). The text is
 * written from the last "Needs attention" list the app loaded, and rewritten every time that list
 * changes, so it says when it was last checked rather than pretending to be live.
 */
const ID = 'hisaab-morning';
const CHANNEL = 'reminders';

export async function allowReminders() {
  if (Platform.OS === 'web') return false;
  await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'Morning reminder', importance: Notifications.AndroidImportance.DEFAULT });
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

export async function stopReminders() {
  if (Platform.OS === 'web') return;
  await Notifications.cancelScheduledNotificationAsync(ID).catch(() => undefined);
}

/* Mounted once behind sign-in. */
export function useMorningReminder() {
  const { t, language } = useApp();
  const [on] = usePhonePref('reminders.morning', 'off');
  const notices = useNotices();
  const items = notices.data;

  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (on !== 'on') { stopReminders(); return; }
    if (!items) return;
    const lines = items.slice(0, 2).map(x => language === 'ne' ? x.title_ne : x.title);
    const checked = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const body = lines.length
      ? t(`Last checked at ${checked}: ${lines.join('. ')}.`, `${checked} मा जाँच्दा: ${lines.join('। ')}।`)
      : t('Nothing needed you when you last checked. Open Hisaab to see today.', 'पछिल्लो पटक जाँच्दा केही बाँकी थिएन। आज हेर्न Hisaab खोल्नुहोस्।');
    (async () => {
      const granted = (await Notifications.getPermissionsAsync()).granted;
      if (!granted) return;
      await Notifications.cancelScheduledNotificationAsync(ID).catch(() => undefined);
      await Notifications.scheduleNotificationAsync({
        identifier: ID,
        content: { title: t('What needs you today', 'आज के गर्नुपर्छ'), body, data: { url: '/notifications' } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: 9, minute: 0, channelId: CHANNEL },
      }).catch(() => undefined);
    })();
  }, [on, items, language]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tapping the reminder opens the list it was written from.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = Notifications.addNotificationResponseReceivedListener(r => {
      const url = r.notification.request.content.data?.url;
      if (typeof url === 'string') router.push(url as never);
    });
    return () => sub.remove();
  }, []);
}
