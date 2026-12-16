import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { useApp } from '../../lib/session';
import { npr } from '../../lib/format';
import { StatTile, Txt } from '../../ui/kit';
import { radius, space } from '../../ui/theme';

/*
 * The top of Home: the one figure that matters today, the two money questions under it (who owes you, what is
 * late) and the two things the counter does most, all inside one forest card so they are under the thumb.
 */
export function HeroCard({ label, value, valueText, detail, tiles, actions }: {
  label: string; value?: number; valueText?: string; detail?: string;
  tiles?: { label: string; value: string; onPress?: () => void }[];
  actions?: { title: string; icon?: ReactNode; onPress: () => void; primary?: boolean }[];
}) {
  const { colors } = useApp();
  const figure = valueText ?? npr(value ?? 0);
  return <View style={{ backgroundColor: colors.forest, borderRadius: radius.lg, borderCurve: 'continuous', padding: space.lg, gap: space.md }}>
    <View accessible accessibilityLabel={`${label}: ${figure}${detail ? `. ${detail}` : ''}`} style={{ gap: space.xs }}>
      <Txt size="small" weight="semibold" color={colors.onForestMuted}>{label}</Txt>
      <Txt size="hero" weight="heavy" numeric selectable color={colors.onForest}>{figure}</Txt>
      {detail ? <Txt size="small" color={colors.onForestMuted}>{detail}</Txt> : null}
    </View>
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
