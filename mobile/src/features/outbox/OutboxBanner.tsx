import { CloudUpload } from 'lucide-react-native';
import { router } from 'expo-router';
import { useApp } from '../../lib/session';
import { Card, Row } from '../../ui/kit';
import { useOnline } from '../../ui/Offline';
import { useOutbox } from './useOutbox';

/* On Home and Bills while bills made offline are still on the phone. Nothing shows once they're sent. */
export function OutboxBanner() {
  const { t, colors } = useApp();
  const online = useOnline();
  const { items } = useOutbox();
  if (!items.length) return null;
  const refused = items.some(x => x.error);
  const n = items.length;
  const title = t(`${n} ${n === 1 ? 'bill' : 'bills'} waiting to send`, `${n} बिल पठाउन बाँकी`);
  const detail = refused ? t('One was not accepted. Tap to fix it.', 'एउटा स्वीकार भएन। मिलाउन थिच्नुहोस्।')
    : online ? t('Sending now', 'पठाउँदैछ') : t('They go to your books when you’re back online', 'जडान भएपछि खातामा जान्छन्');
  return <Card>
    <Row title={title} detail={detail} detailLines={2} last
      icon={<CloudUpload size={20} color={refused ? colors.error : colors.warning}/>} onPress={() => router.push('/outbox')}/>
  </Card>;
}
