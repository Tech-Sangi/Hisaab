import { useState } from 'react';
import { View } from 'react-native';
import { addDays } from '../../lib/format';
import { useApp } from '../../lib/session';
import { Button, Chip, ErrorNotice, Field, Sheet, Txt, useDateLabel } from '../../ui/kit';
import { space } from '../../ui/theme';

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const real = (v: string) => ISO.test(v) && !Number.isNaN(Date.parse(v + 'T12:00:00Z')) && new Date(v + 'T12:00:00Z').toISOString().slice(0, 10) === v;

/* The promised delivery date: quick picks for the usual promises, or a typed AD date. */
export function DeliveryDateSheet({ visible, onClose, initial, earliest, busy, error, onSave }: {
  visible: boolean; onClose: () => void; initial: string | null | undefined; earliest: string; busy: boolean; error: unknown; onSave: (date: string | null) => void;
}) {
  const { t } = useApp();
  return <Sheet visible={visible} onClose={onClose} title={t('Promised delivery date', 'दिने मिति')}>
    {visible && <Body initial={initial} earliest={earliest} busy={busy} error={error} onSave={onSave}/>}
  </Sheet>;
}

function Body({ initial, earliest, busy, error, onSave }: { initial: string | null | undefined; earliest: string; busy: boolean; error: unknown; onSave: (date: string | null) => void }) {
  const { t, me, colors } = useApp();
  const [value, setValue] = useState(initial ?? '');
  const [tried, setTried] = useState(false);
  const label = useDateLabel(real(value) ? value : null);
  const picks: [string, string, number][] = [['Today', 'आज', 0], ['Tomorrow', 'भोलि', 1], ['In 3 days', '३ दिनमा', 3], ['In a week', 'एक हप्तामा', 7]];
  const problem = !value ? '' : !real(value) ? t('Write the date as year-month-day, for example 2026-12-20.', 'मिति वर्ष-महिना-दिन ढाँचामा लेख्नुहोस्, जस्तै 2026-12-20।')
    : value < earliest ? t('The delivery date can’t be before the invoice date.', 'दिने मिति बीजक मितिभन्दा अघि हुन सक्दैन।') : '';
  return <View style={{ paddingHorizontal: space.lg, gap: space.md, paddingBottom: space.md }}>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {picks.map(([en, ne, days]) => { const d = addDays(me.today, days); return <Chip key={en} label={t(en, ne)} selected={value === d} onPress={() => setValue(d)}/>; })}
    </View>
    <Field label={t('Or type a date (AD)', 'वा मिति लेख्नुहोस् (ई.सं.)')} value={value} onChangeText={setValue} placeholder="2026-12-20" keyboardType="numbers-and-punctuation" maxLength={10}
      error={tried ? problem || undefined : undefined} hint={real(value) ? label : undefined}/>
    <ErrorNotice error={error}/>
    <Button title={t('Save delivery date', 'दिने मिति राख्नुहोस्')} busy={busy} onPress={() => { setTried(true); if (!problem) onSave(value || null); }}/>
    {initial ? <Button variant="ghost" title={t('Remove the date', 'मिति हटाउनुहोस्')} disabled={busy} onPress={() => onSave(null)}/> : null}
    <Txt size="small" color={colors.muted}>{t('The customer isn’t told automatically. Jobs are sorted by this date, earliest first.', 'ग्राहकलाई आफैं खबर जाँदैन। काम यही मितिअनुसार, पहिले आउनेलाई माथि राखिन्छ।')}</Txt>
  </View>;
}
