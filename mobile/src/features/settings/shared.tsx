import { Alert, Platform } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, type Me } from '../../lib/api';
import { refreshCompany, useApp } from '../../lib/session';
import { Header, Notice, Screen } from '../../ui/kit';

/* A yes/no question before something that can't be taken back. Resolves true only on the confirm button.
   Alert.alert does nothing in the web preview, so the browser's own confirm stands in there. */
export function confirmAction(title: string, message: string, confirm: string, cancel: string, destructive = true): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(typeof window !== 'undefined' && window.confirm(`${title}\n\n${message}`));
  return new Promise(resolve => {
    Alert.alert(title, message, [
      { text: cancel, style: 'cancel', onPress: () => resolve(false) },
      { text: confirm, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}

/* A short message after a save, on the web preview as well as the phone. */
export function tell(title: string, message?: string) {
  if (Platform.OS === 'web') { if (typeof window !== 'undefined') window.alert(message ? `${title}\n\n${message}` : title); return; }
  Alert.alert(title, message);
}

/* Company settings answer with the fresh "me", so the change shows everywhere at once (and on the website via /changes). */
export function useCompanySave<T>(path: string) {
  const { me } = useApp();
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (body: T) => api<Me>(path, { method: 'PUT', body: JSON.stringify(body) }),
    onSuccess: async data => {
      cache.setQueryData(['me'], data);
      await refreshCompany(cache, me.tenant_id);
    },
  });
}

/* Shown instead of a screen the person's role can't use (the server refuses it anyway). */
export function NotAllowed({ title, who }: { title: string; who: string }) {
  const { t } = useApp();
  return <>
    <Header title={title}/>
    <Screen>
      <Notice>{t(`Only ${who} can change this. Ask them if something here needs to change.`, `यो ${who} ले मात्र बदल्न सक्नुहुन्छ। केही बदल्नुपर्ने भए उहाँलाई भन्नुहोस्।`)}</Notice>
    </Screen>
  </>;
}

export const STAFF_ROLES = ['Sales', 'Warehouse', 'Viewer'];
export const ROLES = ['Owner', 'Accountant', 'Sales', 'Warehouse', 'Viewer'] as const;
