import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as Updates from 'expo-updates';
import { RefreshCw } from 'lucide-react-native';
import { useApp } from '../../lib/session';
import { Button, Card, Row, Txt } from '../../ui/kit';
import { space } from '../../ui/theme';

/*
 * Over-the-air updates (docs/mobile.md). The app already checks once when it starts. A counter phone often keeps
 * Hisaab open all day, so it also checks when the app comes back to the front, at most every 30 minutes, and
 * downloads in the background. A downloaded update waits for a restart: Home says so, and nothing reloads on its
 * own in the middle of a sale.
 */
const EVERY_MS = 30 * 60_000;

/* True in builds that can take updates: release builds with an update URL (set by `eas update:configure`). */
export const updatesOn = Updates.isEnabled && !__DEV__;

async function fetchIfAny() {
  const check = await Updates.checkForUpdateAsync();
  if (check.isAvailable) await Updates.fetchUpdateAsync();
  return check.isAvailable;
}

export function useUpdateChecks() {
  const last = useRef(0);
  useEffect(() => {
    if (!updatesOn) return;
    last.current = Date.now();   // the launch itself just checked
    const sub = AppState.addEventListener('change', state => {
      if (state !== 'active' || Date.now() - last.current < EVERY_MS) return;
      last.current = Date.now();
      fetchIfAny().catch(() => undefined);   // Offline or the server busy: try again next time.
    });
    return () => sub.remove();
  }, []);
}

/* On Home, only once an update has downloaded. */
export function UpdateBanner() {
  const { t, colors } = useApp();
  const { isUpdatePending } = Updates.useUpdates();
  if (!updatesOn || !isUpdatePending) return null;
  return <Card>
    <Row title={t('A new version of Hisaab is ready', 'Hisaab को नयाँ संस्करण तयार छ')} detail={t('Restart when you’re between customers. Takes a few seconds.', 'ग्राहक नभएको बेला फेरि सुरु गर्नुहोस्। केही सेकेन्ड लाग्छ।')} detailLines={2} last
      icon={<RefreshCw size={20} color={colors.link}/>} onPress={() => { Updates.reloadAsync().catch(() => undefined); }}/>
  </Card>;
}

/* Settings, in builds that take updates: what is running, and a button to check now. (The version alone is in the
   Settings footer, so builds without updates show nothing here.) */
export function UpdateSettings({ version }: { version: string }) {
  const { t, colors } = useApp();
  const { isUpdatePending, currentlyRunning } = Updates.useUpdates();
  const [state, setState] = useState<'idle' | 'checking' | 'latest' | 'failed'>('idle');
  if (!updatesOn) return null;
  const build = currentlyRunning.isEmbeddedLaunch ? t('as installed', 'इन्स्टल गरेअनुसार') : t(`update ${currentlyRunning.updateId?.slice(0, 8) ?? ''}`, `अपडेट ${currentlyRunning.updateId?.slice(0, 8) ?? ''}`);
  async function check() {
    setState('checking');
    try { setState((await fetchIfAny()) ? 'idle' : 'latest'); } catch { setState('failed'); }
  }
  return <Card>
    <Txt weight="semibold">{t('App updates', 'एप अपडेट')}</Txt>
    <Txt size="small" color={colors.muted}>{t(`Version ${version}, ${build}`, `संस्करण ${version}, ${build}`)}</Txt>
    {isUpdatePending
      ? <Button title={t('Restart to update', 'अपडेट गर्न फेरि सुरु गर्नुहोस्')} onPress={() => { Updates.reloadAsync().catch(() => undefined); }} style={{ marginTop: space.sm }}/>
      : <>
          <Button variant="quiet" small busy={state === 'checking'} title={t('Check for updates', 'अपडेट खोज्नुहोस्')} onPress={check} style={{ marginTop: space.sm, alignSelf: 'flex-start' }}/>
          {state === 'latest' && <Txt size="small" color={colors.success}>{t('You have the latest version.', 'तपाईंसँग नयाँ संस्करण छ।')}</Txt>}
          {state === 'failed' && <Txt size="small" color={colors.error}>{t('Couldn’t check. Make sure the phone is online and try again.', 'जाँच गर्न सकिएन। फोन अनलाइन छ भनी हेरेर फेरि प्रयास गर्नुहोस्।')}</Txt>}
        </>}
  </Card>;
}
