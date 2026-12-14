import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import type { Contact } from '../../lib/api';
import { initials, npr } from '../../lib/format';
import { useApp } from '../../lib/session';
import { Txt } from '../../ui/kit';
import { space } from '../../ui/theme';
import { canReadStatement, direction, directionLabel, kindName, type Direction } from './model';

export function useDirectionColor() {
  const { colors } = useApp();
  return (d: Direction) => d === 'they-owe' ? colors.success : d === 'you-owe' ? colors.warning : colors.muted;
}

/* One person in the list: monogram, name, what kind, and who owes whom. */
export function ContactRow({ contact, last }: { contact: Contact; last?: boolean }) {
  const { me, t, colors } = useApp();
  const tone = useDirectionColor();
  const hasBalance = contact.balance !== undefined;
  const d = direction(contact.kind, contact.balance);
  const opens = canReadStatement(me, contact.kind);
  const detail = [kindName(contact.kind, t), contact.phone || contact.address || ''].filter(Boolean).join(', ');
  const figure = hasBalance && d !== 'settled' ? npr(Math.abs(Number(contact.balance))) : undefined;
  const label = `${contact.name}, ${detail}${hasBalance ? `, ${directionLabel(d, t)}${figure ? ' ' + figure : ''}` : ''}`;
  const inner = <>
    <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.paper3, alignItems: 'center', justifyContent: 'center' }}>
      <Txt size="small" weight="bold" color={colors.ink2}>{initials(contact.name) || '?'}</Txt>
    </View>
    <View style={{ flex: 1, gap: 1 }}>
      <Txt weight="semibold" numberOfLines={1}>{contact.name}</Txt>
      <Txt size="small" color={colors.muted} numberOfLines={1}>{detail}</Txt>
    </View>
    {hasBalance && <View style={{ alignItems: 'flex-end', gap: 1, maxWidth: '45%' }}>
      {figure ? <Txt weight="bold" numeric color={tone(d)} numberOfLines={1}>{figure}</Txt> : null}
      <Txt size="tiny" color={figure ? tone(d) : colors.muted} numberOfLines={1}>{directionLabel(d, t)}</Txt>
    </View>}
    {opens && <ChevronRight size={18} color={colors.muted}/>}
  </>;
  const style = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: space.md, paddingVertical: space.md, minHeight: 64, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: colors.rule };
  if (!opens) return <View style={style} accessibilityLabel={label}>{inner}</View>;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => router.push(`/contacts/${contact.id}`)} style={({ pressed }) => [style, pressed && { opacity: 0.6 }]}>{inner}</Pressable>;
}
