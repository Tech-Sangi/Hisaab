import { useState } from 'react';
import { Alert, View } from 'react-native';
import { router } from 'expo-router';
import { useApp } from '../../lib/session';
import { adLabel, npr } from '../../lib/format';
import { Button, Card, Empty, Header, Notice, Screen, Txt } from '../../ui/kit';
import { space } from '../../ui/theme';
import { useOnline } from '../../ui/Offline';
import { useOutbox } from '../../features/outbox/useOutbox';
import type { OutboxItem } from '../../lib/outbox';

/* Bills made offline and kept on this phone until they reach the server. */
export default function Outbox() {
  const { t } = useApp();
  const online = useOnline();
  const { items, flush, remove } = useOutbox();
  const [busy, setBusy] = useState(false);
  const refused = items.filter(x => x.error).length;

  async function sendNow() {
    setBusy(true);
    try { await flush(true); } finally { setBusy(false); }
  }

  return <>
    <Header title={t('Waiting to send', 'पठाउन बाँकी')} subtitle={t('Kept on this phone', 'यस फोनमा राखिएको')}/>
    <Screen footer={items.length ? <View style={{ paddingHorizontal: space.lg, paddingTop: space.md }}>
      <Button title={online ? t('Send now', 'अहिले पठाउनुहोस्') : t('Waiting for internet', 'इन्टरनेट कुर्दै')} busy={busy} disabled={!online || busy} onPress={sendNow}/>
    </View> : undefined}>
      {!items.length
        ? <Empty title={t('Everything has been sent', 'सबै पठाइयो')} description={t('Bills you make without internet wait here, and go to your books as soon as the phone is back online.', 'इन्टरनेट नहुँदा बनाएका बिल यहाँ बस्छन्, जडान भएपछि खातामा जान्छन्।')}
            action={<Button variant="quiet" title={t('Back to home', 'गृहपृष्ठमा फर्कनुहोस्')} onPress={() => router.replace('/')}/>}/>
        : <>
          <Notice tone={refused ? 'warning' : 'info'}>{refused
            ? t(`${refused} ${refused === 1 ? 'bill was' : 'bills were'} not accepted. Open the draft to fix it, or remove it from this phone.`, `${refused} बिल स्वीकार भएन। मस्यौदा खोलेर मिलाउनुहोस् वा हटाउनुहोस्।`)
            : online ? t('Sending now. Bill numbers are given when each bill reaches the server.', 'पठाउँदैछ। सर्भरमा पुगेपछि बिल नम्बर मिल्छ।')
            : t('These go to your books by themselves when the phone is back online. Bill numbers are given then.', 'जडान भएपछि यी आफैं खातामा जान्छन्। बिल नम्बर त्यसबेला मिल्छ।')}</Notice>
          {items.map(item => <Waiting key={item.id} item={item} onRemove={() => confirmRemove(item, remove, t)}/>)}
        </>}
    </Screen>
  </>;
}

function Waiting({ item, onRemove }: { item: OutboxItem; onRemove: () => void }) {
  const { t, colors } = useApp();
  const time = new Date(item.created_at);
  const day = `${time.getFullYear()}-${String(time.getMonth() + 1).padStart(2, '0')}-${String(time.getDate()).padStart(2, '0')}`;
  const clock = `${time.getHours() % 12 || 12}:${String(time.getMinutes()).padStart(2, '0')} ${time.getHours() < 12 ? 'am' : 'pm'}`;
  const at = `${adLabel(day)}, ${clock}`;
  return <Card>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt weight="semibold">{item.label}</Txt>
        <Txt size="small" color={colors.muted}>{item.post ? t(`Made ${at}, posts when sent`, `${at} मा बनाइयो, पठाउँदा प्रविष्ट हुन्छ`) : t(`Made ${at}, saves as a draft`, `${at} मा बनाइयो, मस्यौदा बन्छ`)}</Txt>
      </View>
      <Txt weight="bold" numeric>{npr(item.total)}</Txt>
    </View>
    {item.error ? <View style={{ marginTop: space.md, gap: space.sm }}>
      <Notice tone="error">{item.error}</Notice>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {item.doc_id ? <Button small style={{ flex: 1 }} variant="quiet" title={t('Open the draft', 'मस्यौदा खोल्नुहोस्')} onPress={() => router.push({ pathname: '/documents/[id]', params: { id: item.doc_id! } })}/> : null}
        <Button small style={{ flex: 1 }} variant="ghost" title={t('Remove from phone', 'फोनबाट हटाउनुहोस्')} onPress={onRemove}/>
      </View>
    </View> : null}
  </Card>;
}

function confirmRemove(item: OutboxItem, remove: (id: string) => Promise<void>, t: (en: string, ne?: string) => string) {
  const body = item.doc_id
    ? t('It stops trying to send this bill. The draft already on the server stays under Drafts, where you can fix or delete it.', 'यो बिल पठाउन छोडिन्छ। सर्भरमा भएको मस्यौदा Drafts मा रहन्छ।')
    : t('This bill never reached the server, so it will be gone for good.', 'यो बिल सर्भरमा पुगेको छैन, त्यसैले पूरै हराउँछ।');
  Alert.alert(t('Remove this bill from the phone?', 'यो बिल फोनबाट हटाउने?'), body, [
    { text: t('Keep it', 'राख्नुहोस्'), style: 'cancel' },
    { text: t('Remove', 'हटाउनुहोस्'), style: 'destructive', onPress: () => { remove(item.id); } },
  ]);
}
