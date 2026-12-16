import * as Sentry from '@sentry/react-native';
import Constants from 'expo-constants';
import { getPref } from './storage';

/*
 * Crash reports, off unless the person turns them on (Settings › This phone), and only in a
 * build made with EXPO_PUBLIC_SENTRY_DSN set; without one the setting isn't even shown. A report carries
 * the error, the screen's code location, the app version and the phone model. No names, emails, amounts
 * or anything typed: default PII is off, and request bodies, breadcrumbs from the console and the
 * user's IP are stripped before sending.
 */
export const CRASH_DSN = process.env.EXPO_PUBLIC_SENTRY_DSN || '';
let started = false;

export async function startCrashReports() {
  if (started || !CRASH_DSN || (await getPref('crash.reports')) !== 'on') return;
  started = true;
  Sentry.init({
    dsn: CRASH_DSN,
    release: `hisaab-mobile@${Constants.expoConfig?.version ?? '0'}`,
    sendDefaultPii: false,
    tracesSampleRate: 0,
    enableAutoSessionTracking: false,
    maxBreadcrumbs: 20,
    beforeBreadcrumb: b => b.category === 'console' || b.category === 'xhr' || b.category === 'fetch' ? null : b,
    beforeSend: event => { delete event.user; delete event.request; return event; },
  });
}

export function reportCrash(error: unknown) {
  if (started) Sentry.captureException(error);
}
