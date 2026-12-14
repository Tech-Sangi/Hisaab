import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, BookOpen, ClipboardList, FileText, PackageCheck, PackagePlus, ShoppingBag, SlidersHorizontal, Truck, Undo2, UserPlus, Wallet } from 'lucide-react-native';
import type { ComponentType } from 'react';
import { useApp } from '../lib/session';
import { kindLabel } from '../lib/kinds';
import { Sheet, Txt } from './kit';
import { radius, space } from './theme';

type Icon = ComponentType<{ size?: number; color?: string }>;
const icons: Record<string, Icon> = {
  sale: FileText, receipt: ArrowDownLeft, quotation: ClipboardList, sale_return: Undo2, purchase_order: ShoppingBag, goods_receipt: PackageCheck,
  purchase_bill: Truck, payment: ArrowUpRight, purchase_return: Undo2, expense: Wallet, transfer: ArrowLeftRight, stock_adjustment: SlidersHorizontal,
  opening_stock: PackagePlus, journal: BookOpen, opening_balance: BookOpen, cash_transfer: ArrowLeftRight,
};

/* What a person can start from the + button, grouped the way the counter thinks: selling, buying, the rest. */
export function NewSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { me, t, colors } = useApp();
  const allowed = new Set(me.document_kinds as string[]);
  const groups: [string, string[]][] = [
    [t('Selling', 'बिक्री'), ['sale', 'receipt', 'quotation', 'sale_return']],
    [t('Buying', 'खरिद'), ['purchase_bill', 'payment', 'goods_receipt', 'purchase_order', 'purchase_return']],
    [t('Money and stock', 'रकम र मौज्दात'), ['expense', 'transfer', 'stock_adjustment', 'cash_transfer', 'opening_stock', 'journal']],
  ];
  const label = (k: string) => k === 'sale' ? t('New sale', 'नयाँ बिक्री') : k === 'receipt' ? t('Payment received', 'रकम प्राप्त') : k === 'payment' ? t('Pay a supplier', 'आपूर्तिकर्तालाई भुक्तानी') : k === 'cash_transfer' ? t('Move money', 'रकम सार्नुहोस्') : t(...kindLabel[k]);
  const go = (path: string) => { onClose(); router.push(path as never); };
  const canAddContact = ['Owner', 'Accountant', 'Sales'].includes(me.role);
  return <Sheet visible={visible} onClose={onClose} title={t('Record something new', 'नयाँ लेख्नुहोस्')}>
    <ScrollView contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.lg }}>
      {groups.map(([title, kinds]) => {
        const shown = kinds.filter(k => allowed.has(k) && !(k === 'cash_transfer' && me.warehouses.length < 2));
        if (!shown.length) return null;
        return <View key={title} style={{ gap: space.sm }}>
          <Txt size="small" weight="bold" color={colors.muted}>{title}</Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {shown.map((k, i) => {
              const I = icons[k] ?? FileText;
              const lead = i === 0 && k === 'sale';
              return <Pressable key={k} accessibilityRole="button" onPress={() => go(`/new/${k}`)}
                style={({ pressed }) => ({ width: lead ? '100%' : '48.5%', minHeight: lead ? 64 : 58, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, borderRadius: radius.md, backgroundColor: lead ? colors.forest : colors.card, borderWidth: lead ? 0 : 1, borderColor: colors.rule2, opacity: pressed ? 0.85 : 1 })}>
                <I size={lead ? 24 : 20} color={lead ? colors.stamp : colors.forest}/>
                <Txt weight={lead ? 'bold' : 'semibold'} size={lead ? 'heading' : 'small'} color={lead ? colors.onForest : colors.ink} style={{ flex: 1 }} numberOfLines={2}>{label(k)}</Txt>
              </Pressable>;
            })}
          </View>
        </View>;
      })}
      {canAddContact && <Pressable accessibilityRole="button" onPress={() => go('/contacts/edit')} style={({ pressed }) => ({ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.rule2, opacity: pressed ? 0.7 : 1 })}>
        <UserPlus size={20} color={colors.forest}/><Txt weight="semibold" size="small">{t('Add a customer or supplier', 'ग्राहक वा आपूर्तिकर्ता थप्नुहोस्')}</Txt>
      </Pressable>}
    </ScrollView>
  </Sheet>;
}
