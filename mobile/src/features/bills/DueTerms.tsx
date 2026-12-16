import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { addDays, daysBetween } from '../../lib/format';
import { useApp } from '../../lib/session';
import { DateField } from '../../ui/DateField';
import { Chip, Txt, useDateLabel } from '../../ui/kit';
import { space } from '../../ui/theme';

const TERMS = [7, 15, 30];

/*
 * When a credit bill has to be paid, picked the way it is agreed at the counter: "pay in 15 days". Blank keeps
 * the contact's own credit days (the server fills those in). "Pick a date" opens the calendar for anything else.
 */
export function DueTerms({ date, value, onChange, creditDays }: { date: string; value: string; onChange: (v: string) => void; creditDays?: number }) {
  const { t, colors } = useApp();
  const offset = value ? daysBetween(date, value) : null;
  const [custom, setCustom] = useState(() => !!value && offset !== 0 && !TERMS.includes(offset ?? -1));
  const due = useDateLabel(value || (creditDays ? addDays(date, creditDays) : null), false);

  // A chosen term follows the bill date: move the date and the due date moves with it.
  const term = useRef<number | null>(value && !custom ? offset : null);
  useEffect(() => { if (term.current !== null) onChange(addDays(date, term.current)); }, [date]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (n: number | null) => { setCustom(false); term.current = n; onChange(n === null ? '' : addDays(date, n)); };
  return <View style={{ gap: space.sm }}>
    <Txt size="small" weight="medium" color={colors.ink2}>{t('Payment due', 'भुक्तानी भाका')}</Txt>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      <Chip label={creditDays ? t(`Their terms (${creditDays} days)`, `उनको उधारो (${creditDays} दिन)`) : t('No due date', 'भाका छैन')} selected={!value && !custom} onPress={() => pick(null)}/>
      <Chip label={t('On receipt', 'तुरुन्तै')} selected={!custom && value !== '' && offset === 0} onPress={() => pick(0)}/>
      {TERMS.map(n => <Chip key={n} label={t(`${n} days`, `${n} दिन`)} selected={!custom && offset === n} onPress={() => pick(n)}/>)}
      <Chip label={t('Pick a date', 'मिति छान्नुहोस्')} selected={custom} onPress={() => { setCustom(true); term.current = null; }}/>
    </View>
    {custom
      ? <DateField label={t('Due date', 'भुक्तानी मिति')} value={value} onChange={v => { term.current = null; onChange(v); }} min={date} optional quick={false}/>
      : (value || creditDays) ? <Txt size="small" color={colors.muted}>{t(`Due ${due}`, `भाका ${due}`)}</Txt> : null}
  </View>;
}
