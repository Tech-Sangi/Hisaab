import type { ComponentType } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useApp } from '../../lib/session';
import { Card, Empty, SectionTitle, Txt } from '../../ui/kit';
import { space } from '../../ui/theme';

/* How urgent a to-do is. Red is late money, amber is waiting or running low, grey is unfinished work. */
export type Urgency = 'late' | 'soon' | 'todo';
export type Task = {
  key: string; urgency: Urgency; icon: ComponentType<{ size?: number; color?: string }>;
  title: string; detail: string; amount?: string; href: string; rank: number;
};

/*
 * Everything on Home that is waiting for the owner or the counter, in one list ranked by urgency: late
 * customers first, then bills to pay and stock running low, then drafts. One list instead of a card per kind,
 * so the first row is always the next thing to do.
 */
export function NeedsYou({ tasks, limit = 6, seeAll }: { tasks: Task[]; limit?: number; seeAll?: { label: string; href: string } }) {
  const { t, colors } = useApp();
  const order: Record<Urgency, number> = { late: 0, soon: 1, todo: 2 };
  const sorted = [...tasks].sort((a, b) => order[a.urgency] - order[b.urgency] || b.rank - a.rank).slice(0, limit);
  const tone = (u: Urgency) => u === 'late' ? [colors.error, colors.errorBg] : u === 'soon' ? [colors.warning, colors.warningBg] : [colors.ink2, colors.paper3];
  return <>
    <SectionTitle title={t('Needs you', 'तपाईंको काम')} action={seeAll && tasks.length > limit ? seeAll.label : undefined} onAction={seeAll ? () => router.push(seeAll.href as never) : undefined}/>
    <Card style={{ paddingVertical: space.xs }}>
      {!sorted.length
        ? <Empty title={t('Nothing needs you right now', 'अहिले केही बाँकी छैन')} description={t('Late payments, bills to pay, low stock and unfinished drafts show up here.', 'ढिला भुक्तानी, तिर्नुपर्ने बिल, कम मौज्दात र अधुरा मस्यौदा यहाँ देखिन्छन्।')}/>
        : sorted.map((task, i) => {
          const [fg, bg] = tone(task.urgency);
          const Icon = task.icon;
          return <Pressable key={task.key} accessibilityRole="button" accessibilityLabel={`${task.title}. ${task.detail}${task.amount ? `. ${task.amount}` : ''}`}
            onPress={() => router.push(task.href as never)}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, minHeight: 60, opacity: pressed ? 0.6 : 1,
              borderBottomWidth: i === sorted.length - 1 ? 0 : StyleSheet.hairlineWidth, borderBottomColor: colors.rule })}>
            <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
              <Icon size={18} color={fg}/>
            </View>
            <View style={{ flex: 1, gap: 1 }}>
              <Txt weight="semibold" numberOfLines={2}>{task.title}</Txt>
              <Txt size="small" color={task.urgency === 'todo' ? colors.muted : fg} numberOfLines={2}>{task.detail}</Txt>
            </View>
            {task.amount ? <Txt weight="bold" numeric numberOfLines={1} style={{ flexShrink: 0 }}>{task.amount}</Txt> : null}
          </Pressable>;
        })}
    </Card>
  </>;
}
