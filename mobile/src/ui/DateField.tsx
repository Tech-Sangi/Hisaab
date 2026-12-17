import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { api } from '../lib/api';
import { addDays } from '../lib/format';
import { useApp } from '../lib/session';
import { Chip, Field, Txt, useDateLabel } from './kit';
import { space } from './theme';

/*
 * A calendar day typed in the calendar the person uses: AD (2026-12-14) or BS (2083-08-28). BS is converted
 * by the server's calendar, the same one the website uses, so a date means the same day everywhere.
 * `value` is always the AD ISO date the API takes.
 */
export function DateField({ label, value, onChange, max, min, optional, hint, quick = true }: {
  label: string; value: string; onChange: (ad: string) => void; max?: string; min?: string; optional?: boolean; hint?: string; quick?: boolean;
}) {
  const { calendar, t, me, colors } = useApp();
  const [text, setText] = useState(value);
  const [error, setError] = useState('');
  const shown = useDateLabel(value || null);

  // The box follows the saved value; a BS date has to be fetched, so this stays an effect.
  useEffect(() => {
    let live = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- same effect as the async BS lookup below
    if (!value) { setText(''); return; }
    if (calendar === 'ad') setText(value);
    else api<{ bs: string }>(`/calendar?date=${value}`).then(x => { if (live) setText(x.bs); }).catch(() => undefined);
    return () => { live = false; };
  }, [value, calendar]);

  async function commit() {
    const raw = text.trim();
    if (!raw) { if (optional) { setError(''); onChange(''); } else setError(t('Enter a date.', 'मिति लेख्नुहोस्।')); return; }
    if (!/^\d{4}-\d{1,2}-\d{1,2}$/.test(raw)) { setError(calendar === 'bs' ? t('Write it as 2083-08-28.', '२०८३-०८-२८ जस्तो लेख्नुहोस् (अंग्रेजी अंकमा)।') : t('Write it as 2026-12-14.', '2026-12-14 जस्तो लेख्नुहोस्।')); return; }
    try {
      const ad = calendar === 'bs' ? (await api<{ ad: string }>(`/calendar?date=${encodeURIComponent(raw)}&calendar=bs`)).ad : new Date(raw + 'T12:00:00Z').toISOString().slice(0, 10);
      if (max && ad > max) { setError(t('This date is in the future.', 'यो मिति भविष्यको हो।')); return; }
      if (min && ad < min) { setError(t('This date is too early.', 'यो मिति धेरै अघिको हो।')); return; }
      setError('');
      onChange(ad);
    } catch {
      setError(t('That date doesn’t exist in this calendar.', 'यो मिति पात्रोमा छैन।'));
    }
  }

  return <View style={{ gap: space.xs }}>
    <Field label={`${label} (${calendar.toUpperCase()})`} value={text} onChangeText={setText} onBlur={commit} onSubmitEditing={commit} keyboardType="numbers-and-punctuation"
      placeholder={calendar === 'bs' ? '2083-08-28' : '2026-12-14'} error={error} hint={!error ? (hint ?? (value ? shown : undefined)) : undefined} maxLength={10}/>
    {quick && <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
      <Chip label={t('Today', 'आज')} selected={value === me.today} onPress={() => { setError(''); onChange(me.today); }}/>
      <Chip label={t('Yesterday', 'हिजो')} selected={value === addDays(me.today, -1)} onPress={() => { setError(''); onChange(addDays(me.today, -1)); }}/>
      {optional && !!value && <Chip label={t('Clear', 'हटाउनुहोस्')} onPress={() => { setError(''); onChange(''); }}/>}
      {calendar === 'bs' && !!value && <Txt size="tiny" color={colors.muted}>AD {value}</Txt>}
    </View>}
  </View>;
}
