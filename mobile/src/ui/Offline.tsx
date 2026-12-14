import { View } from 'react-native';
import { useNetworkState } from 'expo-network';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WifiOff } from 'lucide-react-native';
import { useSession } from '../lib/session';
import { Txt } from './kit';
import { space } from './theme';

/* A thin bar when the phone has no internet. Drafts stay on the phone; posting needs a connection. */
export function Offline() {
  const { colors, t } = useSession();
  const net = useNetworkState();
  const insets = useSafeAreaInsets();
  if (net.isConnected !== false) return null;
  return <View accessibilityRole="alert" style={{ position: 'absolute', zIndex: 10, left: 0, right: 0, top: 0, paddingTop: insets.top + 2, paddingBottom: 6, paddingHorizontal: space.lg, backgroundColor: colors.warningBg, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
    <WifiOff size={16} color={colors.warning}/>
    <Txt size="small" weight="semibold" color={colors.warning} style={{ flex: 1 }}>{t('Offline. Drafts are kept on this phone; reconnect to save or post.', 'इन्टरनेट छैन। मस्यौदा फोनमै छ; सुरक्षित वा प्रविष्ट गर्न जडान गर्नुहोस्।')}</Txt>
  </View>;
}

export function useOnline() {
  const net = useNetworkState();
  return net.isConnected !== false;
}
