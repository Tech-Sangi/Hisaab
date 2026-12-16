import { useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Svg, { G, Line, Rect, Text as SvgText } from 'react-native-svg';
import { npr, nprShort } from '../../lib/format';
import { useApp } from '../../lib/session';
import { Txt } from '../../ui/kit';
import { fonts, radius, space } from '../../ui/theme';

/* The website's chart colours (web/style.css .b0-.b4, .p0-.p5, .wf-bar), so a report reads the same on both. */
export function useChartColors() {
  const { colors, scheme } = useApp();
  const dark = scheme === 'dark';
  return {
    total: colors.forest, up: '#8ccf2f', down: '#e0a526', neg: colors.error,
    buckets: [colors.forest, '#8ccf2f', '#e0a526', '#e2685b', dark ? '#ff6b5b' : '#a8281c'],
    parts: [colors.forest, '#8ccf2f', '#e0a526', '#5b8f72', '#b7d9a0', dark ? '#b49a57' : '#7a6a3a'],
    track: colors.paper3,
  };
}

const short = (v: number) => nprShort(v).replace('Rs. ', '');

/* Waterfall: a starting total, what added to or took from it, and where it ended. */
export type Step = { key: string; label: string; value: number; kind: 'total' | 'up' | 'down' };
export function Waterfall({ steps, label, zoom = false }: { steps: Step[]; label: string; zoom?: boolean }) {
  const { colors, t, language } = useApp();
  const c = useChartColors();
  const [w, setW] = useState(0);
  const font = fonts[language];
  if (!steps.length) return null;
  // Each bar starts where the running level stands; a total bar starts from zero.
  const bars: (typeof steps[number] & { from: number; to: number })[] = [];
  for (const s of steps) {
    const level = bars.length ? bars[bars.length - 1].to : 0;
    const from = s.kind === 'total' ? 0 : level;
    const to = s.kind === 'total' ? s.value : s.kind === 'up' ? level + s.value : level - s.value;
    bars.push({ ...s, from, to });
  }
  const h = 232, top = 24, base = h - 56;
  const levels = bars.flatMap(b => b.kind === 'total' ? [b.to] : [b.from, b.to]);
  const hi = Math.max(...levels, 1);
  let lo = Math.min(...levels, 0);
  // For a small change on a large balance, start the scale just under the lowest level, and say so.
  if (zoom && Math.min(...levels) > 0 && hi > Math.min(...levels)) { const min = Math.min(...levels); lo = Math.max(0, min - (hi - min) * 1.2); }
  if (zoom) bars.forEach(b => { if (b.kind === 'total') b.from = lo; });
  const y = (v: number) => base - ((v - lo) / (hi - lo || 1)) * (base - top);
  const slot = w / bars.length, bw = Math.min(slot * 0.56, 56);
  // Wrap each label to its own bar's width (about 6 px a character at 11 px), up to three lines, so neighbours never overlap.
  const words = (text: string) => {
    const max = Math.max(5, Math.floor((slot - 4) / 6.2));
    const lines: string[] = [];
    for (const word of text.split(' ')) {
      const last = lines[lines.length - 1];
      if (last !== undefined && (last + ' ' + word).length <= max) lines[lines.length - 1] = last + ' ' + word; else lines.push(word);
    }
    if (lines.length > 3) { lines.length = 3; lines[2] = lines[2].slice(0, max - 1) + '…'; }
    return lines.map(l => l.length > max ? l.slice(0, max - 1) + '…' : l);
  };
  return <View onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)} accessible accessibilityRole="image"
    accessibilityLabel={`${label}: ${steps.map(s => `${s.label} ${npr(s.value)}`).join(', ')}`}>
    {w > 0 && <Svg width={w} height={h}>
      <Line x1={0} x2={w} y1={y(Math.max(lo, 0))} y2={y(Math.max(lo, 0))} stroke={colors.rule2} strokeWidth={1}/>
      {lo > 0 && <SvgText x={0} y={12} fontSize={11} fontFamily={font.regular} fill={colors.muted}>{t('Scale starts at', 'स्केल सुरु')} {short(lo)}</SvgText>}
      {bars.map((b, i) => {
        const cx = slot * i + slot / 2;
        const y1 = y(Math.max(b.from, b.to)), y2 = y(Math.min(b.from, b.to));
        const fill = b.kind === 'total' ? (b.to < 0 ? c.neg : c.total) : b.kind === 'up' ? c.up : c.down;
        return <G key={b.key}>
          {i > 0 && <Line x1={cx - slot + bw / 2} x2={cx - bw / 2} y1={y(bars[i - 1].to)} y2={y(bars[i - 1].to)} stroke={colors.muted} strokeDasharray="3 3" opacity={0.6}/>}
          <Rect x={cx - bw / 2} y={y1} width={bw} height={Math.max(y2 - y1, 2)} rx={5} fill={fill}/>
          <SvgText x={cx} y={y1 - 6} fontSize={11} fontFamily={font.bold} fill={colors.ink} textAnchor="middle">{b.kind === 'down' || (b.kind === 'total' && b.value < 0) ? '−' : b.kind === 'up' ? '+' : ''}{short(Math.abs(b.value))}</SvgText>
          {words(b.label).map((l, j) => <SvgText key={j} x={cx} y={base + 16 + j * 13} fontSize={11} fontFamily={b.kind === 'total' ? font.bold : font.regular} fill={b.kind === 'total' ? colors.ink : colors.muted} textAnchor="middle">{l}</SvgText>)}
        </G>;
      })}
    </Svg>}
    {w === 0 && <View style={{ height: h }}/>}
  </View>;
}

/* One bar split into parts, with a legend of names and amounts under it. */
export function StackBar({ parts, label }: { parts: { key: string; label: string; value: number; color: string }[]; label: string }) {
  const { colors } = useApp();
  const shown = parts.filter(p => p.value > 0);
  const total = shown.reduce((s, p) => s + p.value, 0);
  if (!total) return null;
  return <View style={{ gap: space.sm }}>
    <View accessible accessibilityRole="image" accessibilityLabel={`${label}: ${shown.map(p => `${p.label} ${npr(p.value)}`).join(', ')}`}
      style={{ flexDirection: 'row', gap: 3, height: 14, borderRadius: radius.pill, overflow: 'hidden', backgroundColor: colors.paper3 }}>
      {shown.map(p => <View key={p.key} style={{ flex: p.value / total, backgroundColor: p.color, borderRadius: 4 }}/>)}
    </View>
    <View>
      {parts.map(p => <View key={p.key} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 3 }}>
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: p.color }}/>
        <Txt size="small" style={{ flex: 1 }} numberOfLines={1}>{p.label}</Txt>
        <Txt size="small" weight="semibold" numeric>{npr(p.value)}</Txt>
      </View>)}
    </View>
  </View>;
}

/* Ranked bars: biggest first, name and amount above a thin track. */
export type RankRow = { key: string; label: string; value: number; sub?: string; warn?: boolean };
export function RankBars({ rows, label }: { rows: RankRow[]; label: string }) {
  const { colors } = useApp();
  const c = useChartColors();
  const max = Math.max(...rows.map(r => Math.abs(r.value)), 1);
  return <View accessibilityLabel={label} style={{ gap: space.md }}>
    {rows.map(r => <View key={r.key} style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'baseline' }}>
        <View style={{ flex: 1 }}>
          <Txt size="small" weight="medium" numberOfLines={1}>{r.label}</Txt>
          {r.sub ? <Txt size="tiny" color={colors.muted}>{r.sub}</Txt> : null}
        </View>
        <Txt size="small" weight="bold" numeric>{npr(r.value)}</Txt>
      </View>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: c.track, overflow: 'hidden' }}>
        <View style={{ width: `${(Math.abs(r.value) / max) * 100}%`, height: '100%', borderRadius: 4, backgroundColor: r.warn ? c.down : c.total }}/>
      </View>
    </View>)}
  </View>;
}
