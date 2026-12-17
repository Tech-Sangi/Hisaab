import { useState } from 'react';
import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { addDays } from '../../lib/format';
import { useApp } from '../../lib/session';
import { Chip, ChipRow, Field, Txt, useDateLabel } from '../../ui/kit';
import { space } from '../../ui/theme';

/*
 * The period every report is run for. "This month" and "Last month" follow the calendar the person chose
 * (a BS month for BS users, as the shop counts it); the fiscal year starts on 1 Shrawan. The server converts
 * BS to AD (/calendar?calendar=bs), so the app never carries its own BS tables.
 */
export type Preset = 'month' | 'last' | 'fy' | 'custom';
export type RangeValue = { preset: Preset; start: string; end: string };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const pad = (n: number) => String(n).padStart(2, '0');

function useBsToAd(bs: string | null) {
  return useQuery({ queryKey: ['bs-to-ad', bs], queryFn: () => api<{ ad: string }>(`/calendar?date=${bs}&calendar=bs`), enabled: !!bs, staleTime: Infinity, gcTime: 24 * 3600_000 });
}

/* Resolves a preset to AD start/end. Returns null while a BS date is still being converted. */
export function useResolvedRange(value: RangeValue): { start: string; end: string } | null {
  const { me, calendar } = useApp();
  const today = me.today;
  const [by, bm] = me.calendar.bs.split('-').map(Number);
  const bsMonthStart = `${by}-${pad(bm)}-01`;
  const bsLastMonthStart = bm === 1 ? `${by - 1}-12-01` : `${by}-${pad(bm - 1)}-01`;
  const fyStartBs = `${me.calendar.fiscal_year.split('/')[0]}-04-01`;
  const bs = calendar === 'bs';
  const thisMonth = useBsToAd(bs && (value.preset === 'month' || value.preset === 'last') ? bsMonthStart : null);
  const lastMonth = useBsToAd(bs && value.preset === 'last' ? bsLastMonthStart : null);
  const fy = useBsToAd(value.preset === 'fy' ? fyStartBs : null);

  if (value.preset === 'custom') return ISO.test(value.start) && ISO.test(value.end) && value.start <= value.end ? { start: value.start, end: value.end } : null;
  if (value.preset === 'fy') return fy.data ? { start: fy.data.ad, end: today } : null;
  if (value.preset === 'month') {
    if (!bs) return { start: today.slice(0, 7) + '-01', end: today };
    return thisMonth.data ? { start: thisMonth.data.ad, end: today } : null;
  }
  // Last month
  if (!bs) {
    const first = today.slice(0, 7) + '-01';
    const end = addDays(first, -1);
    return { start: end.slice(0, 7) + '-01', end };
  }
  return thisMonth.data && lastMonth.data ? { start: lastMonth.data.ad, end: addDays(thisMonth.data.ad, -1) } : null;
}

/* Turns route params into a range, so the index and each report share one period. */
export function rangeFromParams(params: { range?: string; start?: string; end?: string }): RangeValue {
  const preset = (['month', 'last', 'fy', 'custom'] as const).find(p => p === params.range) ?? 'month';
  return { preset, start: params.start ?? '', end: params.end ?? '' };
}

export function rangeQuery(value: RangeValue) {
  return value.preset === 'custom' ? `range=custom&start=${value.start}&end=${value.end}` : `range=${value.preset}`;
}

/* The period control: four chips, and two date fields for Custom. */
export function RangePicker({ value, onChange }: { value: RangeValue; onChange: (v: RangeValue) => void }) {
  const { t, me, colors } = useApp();
  const [start, setStart] = useState(value.start);
  const [end, setEnd] = useState(value.end);
  // A new period from outside (a preset chip) replaces what was typed; adjusted during render.
  const [shown, setShown] = useState(value);
  if (shown.start !== value.start || shown.end !== value.end) { setShown(value); setStart(value.start); setEnd(value.end); }
  const presets: [Preset, string, string][] = [
    ['month', 'This month', 'यो महिना'], ['last', 'Last month', 'गत महिना'], ['fy', 'This fiscal year', 'यो आर्थिक वर्ष'], ['custom', 'Custom', 'आफैं छान्नुहोस्'],
  ];
  const startError = start && !ISO.test(start) ? t('Use YYYY-MM-DD, for example 2026-07-17.', 'YYYY-MM-DD लेख्नुहोस्, जस्तै 2026-07-17।') : '';
  const endError = end && !ISO.test(end) ? t('Use YYYY-MM-DD, for example 2026-07-17.', 'YYYY-MM-DD लेख्नुहोस्, जस्तै 2026-07-17।')
    : end > me.today ? t('Choose today or an earlier day.', 'आज वा अघिल्लो दिन छान्नुहोस्।')
    : start && end && ISO.test(start) && start > end ? t('The end comes before the start.', 'अन्तिम मिति सुरु मितिभन्दा अघि छ।') : '';
  const commit = (s: string, e: string) => {
    if (ISO.test(s) && ISO.test(e) && s <= e && e <= me.today) onChange({ preset: 'custom', start: s, end: e });
  };
  return <View style={{ gap: space.sm }}>
    <ChipRow>
      {presets.map(([key, en, ne]) => <Chip key={key} label={t(en, ne)} selected={value.preset === key} onPress={() => {
        if (key !== 'custom') return onChange({ preset: key, start: '', end: '' });
        const s = value.start || me.today.slice(0, 7) + '-01';
        const e = value.end || me.today;
        setStart(s); setEnd(e);
        onChange({ preset: 'custom', start: s, end: e });
      }}/>)}
    </ChipRow>
    {value.preset === 'custom' && <View style={{ flexDirection: 'row', gap: space.md }}>
      <View style={{ flex: 1 }}>
        <Field label={t('From (AD)', 'देखि (AD)')} value={start} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" maxLength={10} autoCorrect={false}
          onChangeText={v => { setStart(v); commit(v, end); }} error={startError}/>
        {ISO.test(start) && !startError && <DateHint value={start}/>}
      </View>
      <View style={{ flex: 1 }}>
        <Field label={t('To (AD)', 'सम्म (AD)')} value={end} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" maxLength={10} autoCorrect={false}
          onChangeText={v => { setEnd(v); commit(start, v); }} error={endError}/>
        {ISO.test(end) && !endError && <DateHint value={end}/>}
      </View>
    </View>}
    {value.preset === 'fy' && <Txt size="small" color={colors.muted}>{t(`Fiscal year ${me.calendar.fiscal_year} BS, from 1 Shrawan to today.`, `आर्थिक वर्ष ${me.calendar.fiscal_year}, १ साउनदेखि आजसम्म।`)}</Txt>}
  </View>;
}

function DateHint({ value }: { value: string }) {
  const { colors } = useApp();
  const label = useDateLabel(value);
  return <Txt size="small" color={colors.muted}>{label}</Txt>;
}

/* "1 Mangsir to 28 Mangsir 2083" in the person's calendar. */
export function RangeLabel({ start, end, asOf }: { start: string; end: string; asOf?: boolean }) {
  const { t, colors } = useApp();
  const from = useDateLabel(start);
  const to = useDateLabel(end);
  return <Txt size="small" color={colors.muted}>{asOf ? t(`As of ${to}`, `${to} सम्मको`) : t(`${from} to ${to}`, `${from} देखि ${to} सम्म`)}</Txt>;
}
