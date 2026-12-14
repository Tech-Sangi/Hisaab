import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Line, Path, Text as SvgText } from 'react-native-svg';
import type { Summary } from '../../lib/api';
import { addDays, num } from '../../lib/format';
import { useApp } from '../../lib/session';
import { Txt, useDateLabel } from '../../ui/kit';
import { fonts, space } from '../../ui/theme';

const short = (v: number) => v >= 100000 ? `${num(Math.round(v / 10000) / 10)}L` : v >= 1000 ? `${num(Math.round(v / 100) / 10)}k` : num(Math.round(v), 0);

/* A bar rounded at the top only, standing on the base line. */
function pill(x: number, w: number, base: number, h: number) {
  if (h <= 0) return '';
  const r = Math.min(w / 2, h);
  return `M${x},${base} V${base - h + r} A${r},${r} 0 0 1 ${x + w},${base - h + r} V${base} Z`;
}

/*
 * What was sold and what those goods cost, day by day for the period (summary.history). The gap between the
 * two bars is the gross margin, which is the thing an owner acts on: a day where they touch means pricing or
 * discounts need a look. Drawn with react-native-svg, sized to the card.
 */
export function SalesCostChart({ history, start, end }: { history: Summary['history']; start: string; end: string }) {
  const { colors, t, me, language } = useApp();
  const [width, setWidth] = useState(0);
  const last = end < me.today ? end : me.today;
  const firstLabel = useDateLabel(start, false);
  const lastLabel = useDateLabel(last, false);
  const byDate = new Map(history.map(d => [d.date, d]));
  const days: { date: string; sold: number; cost: number }[] = [];
  for (let d = start; d <= last && days.length < 62; d = addDays(d, 1)) {
    const h = byDate.get(d);
    days.push({ date: d, sold: Number(h?.sales ?? 0), cost: Number(h?.cost ?? 0) });
  }
  const sold = days.reduce((s, d) => s + d.sold, 0), cost = days.reduce((s, d) => s + d.cost, 0);
  if (!days.some(d => d.sold || d.cost)) {
    return <Txt size="small" color={colors.muted}>{t('No sales posted in this period yet. Each posted invoice adds a bar here.', 'यस अवधिमा बिक्री प्रविष्ट भएको छैन। प्रत्येक प्रविष्ट बीजकले यहाँ बार थप्छ।')}</Txt>;
  }
  const height = 170, left = 40, right = Math.max(width - 4, left + 10), base = height - 8, top = 10;
  const max = Math.max(...days.flatMap(d => [d.sold, d.cost]), 1);
  const step = 10 ** Math.floor(Math.log10(max));
  const ceil = Math.ceil(max / step) * step;
  const y = (v: number) => base - (v / ceil) * (base - top);
  const slot = (right - left) / days.length;
  const bar = Math.max(Math.min(slot * 0.32, 10), 2);
  const label = t(`Sales and cost of goods each day. Sold ${num(sold)} rupees, goods cost ${num(cost)} rupees.`, `दैनिक बिक्री र सामानको लागत। बिक्री ${num(sold)} रुपैयाँ, लागत ${num(cost)} रुपैयाँ।`);
  return <View style={{ gap: space.xs }}>
    <View style={{ flexDirection: 'row', gap: space.lg }}>
      <Legend color={colors.forest} label={t('Sold', 'बिक्री')}/>
      <Legend color={colors.chartSales} label={t('Cost of goods', 'सामानको लागत')}/>
    </View>
    <View accessible accessibilityRole="image" accessibilityLabel={label} onLayout={e => setWidth(e.nativeEvent.layout.width)} style={{ height }}>
      {width > 0 && <Svg width={width} height={height}>
        {[0.5, 1].map(f => <Line key={f} x1={left} x2={right} y1={y(ceil * f)} y2={y(ceil * f)} stroke={colors.rule} strokeWidth={1}/>)}
        {[0.5, 1].map(f => <SvgText key={`l${f}`} x={left - 6} y={y(ceil * f) + 4} fontSize={10.5} fontFamily={fonts[language].regular} fill={colors.muted} textAnchor="end">{short(ceil * f)}</SvgText>)}
        <Line x1={left} x2={right} y1={base} y2={base} stroke={colors.rule2} strokeWidth={1}/>
        {days.map((d, i) => {
          const cx = left + slot * i + slot / 2;
          const h = d.sold ? Math.max(base - y(d.sold), 2) : 0;
          return h ? <Path key={d.date} d={pill(cx - bar - 0.5, bar, base, h)} fill={colors.forest}/> : null;
        })}
        {days.map((d, i) => {
          const cx = left + slot * i + slot / 2;
          const h = d.cost ? Math.max(base - y(d.cost), 2) : 0;
          return h ? <Path key={`c${d.date}`} d={pill(cx + 0.5, bar, base, h)} fill={colors.chartSales}/> : null;
        })}
      </Svg>}
    </View>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingLeft: left }}>
      <Txt size="tiny" color={colors.muted}>{firstLabel}</Txt>
      <Txt size="tiny" weight="semibold" color={colors.ink2}>{last === me.today ? t('Today', 'आज') : lastLabel}</Txt>
    </View>
  </View>;
}

function Legend({ color, label }: { color: string; label: string }) {
  const { colors } = useApp();
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
    <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color, borderWidth: 1, borderColor: colors.rule2 }}/>
    <Txt size="small" color={colors.ink2}>{label}</Txt>
  </View>;
}
