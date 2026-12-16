import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { useApp } from '../../lib/session';
import { addDays, npr } from '../../lib/format';
import { StatTile, Txt } from '../../ui/kit';
import { Perforation } from '../../ui/Perforation';
import { radius, space } from '../../ui/theme';
import { useHomeLine } from './HomeHeader';

/*
 * The top of Home: a green bill stub under the native "Today" title. It says whose figures these are, holds the
 * one figure that matters today, the last seven days as small bars (today in the lime stamp colour), the two
 * money questions (who owes you, what is late) and the two things the counter does most. Its bottom edge is the
 * perforated tear line of a bill book, the app's one signature shape.
 */
export function HeroCard({ label, value, valueText, detail, tiles, actions, week }: {
  label: string; value?: number; valueText?: string; detail?: string;
  tiles?: { label: string; value: string; onPress?: () => void }[];
  actions?: { title: string; icon?: ReactNode; onPress: () => void; primary?: boolean }[];
  week?: { date: string; value: number }[];
}) {
  const { colors, t } = useApp();
  const figure = valueText ?? npr(value ?? 0);
  const whose = useHomeLine();
  const weekTotal = week?.reduce((sum, d) => sum + d.value, 0) ?? 0;
  const weekLine = week && week.length ? t(`Last 7 days: ${npr(weekTotal)} in all`, `पछिल्ला ७ दिन: जम्मा ${npr(weekTotal)}`) : '';
  return <View style={{ backgroundColor: colors.forest, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, borderCurve: 'continuous', overflow: 'hidden' }}>
    <View style={{ paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.xl, gap: space.lg }}>
      <Txt size="tiny" weight="medium" numberOfLines={1} color={colors.onForestMuted}>{whose}</Txt>
      <View accessible accessibilityLabel={`${label}: ${figure}${detail ? `. ${detail}` : ''}${weekLine ? `. ${weekLine}` : ''}`} style={{ gap: space.xs }}>
        <Txt size="small" weight="semibold" color={colors.onForestMuted}>{label}</Txt>
        <Txt size="hero" weight="heavy" numeric selectable color={colors.onForest}>{figure}</Txt>
        {detail ? <Txt size="small" color={colors.onForestMuted}>{detail}</Txt> : null}
      </View>
      {week && week.length > 0 && <WeekBars days={week}/>}
      {tiles && tiles.length > 0 && <View style={{ flexDirection: 'row', gap: space.sm }}>
        {tiles.map(x => <StatTile key={x.label} onForest label={x.label} value={x.value} onPress={x.onPress}/>)}
      </View>}
      {actions && actions.length > 0 && <View style={{ flexDirection: 'row', gap: space.sm }}>
        {actions.map(a => <Pressable key={a.title} accessibilityRole="button" onPress={a.onPress}
          style={({ pressed }) => ({ flex: 1, minHeight: 52, borderRadius: 14, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, paddingHorizontal: space.md,
            backgroundColor: a.primary ? (pressed ? colors.mint : '#ffffff') : (pressed ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.14)') })}>
          {a.icon}
          <Txt weight="bold" color={a.primary ? '#0f2a1e' : colors.onForest} numberOfLines={1}>{a.title}</Txt>
        </Pressable>)}
      </View>}
    </View>
    <Perforation hole={9}/>
  </View>;
}

const dayLetters = { en: ['S', 'M', 'T', 'W', 'T', 'F', 'S'], ne: ['आ', 'सो', 'मं', 'बु', 'बि', 'शु', 'श'] } as const;

/* The last seven days ending today, from whatever the home already loaded. Today's bar is the lime one. */
export function lastSevenDays(today: string, valueOn: (date: string) => number) {
  return Array.from({ length: 7 }, (_, i) => { const date = addDays(today, i - 6); return { date, value: valueOn(date) }; });
}

function WeekBars({ days }: { days: { date: string; value: number }[] }) {
  const { colors, language } = useApp();
  const max = Math.max(...days.map(d => d.value), 1);
  const tall = 44;
  // Decoration for sighted people: the week's total is read out with the figure above. Not `accessible`, so it
  // isn't a focus stop either; as an empty focusable view Android drew its keyboard-focus highlight over it.
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
    {days.map((d, i) => {
      const today = i === days.length - 1;
      const h = d.value > 0 ? Math.max(6, Math.round((d.value / max) * tall)) : 3;
      const weekday = new Date(`${d.date}T00:00:00`).getDay();
      return <View key={d.date} style={{ flex: 1, alignItems: 'center', gap: space.xs }}>
        <View style={{ height: tall, justifyContent: 'flex-end', alignItems: 'center', width: '100%' }}>
          <View style={{ height: h, width: '62%', maxWidth: 22, borderRadius: 4, backgroundColor: today ? colors.stamp : 'rgba(255,255,255,0.26)' }}/>
        </View>
        <Txt size="tiny" weight={today ? 'bold' : 'medium'} color={today ? colors.onForest : colors.onForestMuted}>{dayLetters[language][weekday]}</Txt>
      </View>;
    })}
  </View>;
}

/* A label and its figure on one line inside a card. */
export function Line({ label, value, tone, hint }: { label: string; value: string; tone?: 'error' | 'warning'; hint?: string }) {
  const { colors } = useApp();
  const color = tone === 'error' ? colors.error : tone === 'warning' ? colors.warning : colors.ink;
  return <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingVertical: 4 }}>
    <View style={{ flex: 1 }}>
      <Txt color={colors.ink2}>{label}</Txt>
      {hint ? <Txt size="tiny" color={colors.muted}>{hint}</Txt> : null}
    </View>
    <Txt weight="bold" numeric color={color}>{value}</Txt>
  </View>;
}
