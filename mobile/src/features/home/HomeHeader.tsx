import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Bell, Check, Warehouse } from 'lucide-react-native';
import { useApp } from '../../lib/session';
import { IconButton, Sheet, Txt, useDateLabel } from '../../ui/kit';
import { useLightStatusBar } from '../../ui/Perforation';
import { space } from '../../ui/theme';
import { useNotices } from './notices';

/*
 * The top of the forest cover on Home: company name, which warehouse the figures are for (Owner/Accountant with
 * several) and today's date, the bell. The hero card below continues the same green and ends in the tear line.
 */
export function HomeHeader() {
  const { me, t, colors, warehouse, setWarehouse } = useApp();
  const insets = useSafeAreaInsets();
  useLightStatusBar();
  const notices = useNotices();
  const [picking, setPicking] = useState(false);
  const today = useDateLabel(me.today);
  const canPick = ['Owner', 'Accountant'].includes(me.role) && me.warehouses.length > 1 && !me.warehouse_id;
  const own = me.warehouse_id ? me.warehouses.find(w => w.id === me.warehouse_id)?.name : undefined;
  const viewing = warehouse ? me.warehouses.find(w => w.id === warehouse)?.name : undefined;
  const subtitle = canPick ? `${viewing ?? t('All warehouses', 'सबै गोदाम')}, ${today}` : own ? `${own}, ${today}` : today;
  const items = notices.data ?? [];
  const bellLabel = items.length ? t(`Reminders: ${items.length} need attention`, `सूचना: ${items.length} वटामा ध्यान दिनुपर्छ`) : t('Reminders: nothing needs attention', 'सूचना: ध्यान दिनुपर्ने केही छैन');
  const options = [{ id: '', name: t('All warehouses', 'सबै गोदाम') }, ...me.warehouses];
  return <>
    <View style={{ backgroundColor: colors.forest, paddingTop: insets.top + space.sm, paddingBottom: space.sm, paddingLeft: space.lg, paddingRight: space.sm, flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
      <View style={{ flex: 1 }}>
        <Txt size="title" weight="heavy" numberOfLines={1} color={colors.onForest} accessibilityRole="header">{me.company.name}</Txt>
        <Txt size="small" numberOfLines={1} color={colors.onForestMuted}>{subtitle}</Txt>
      </View>
      {canPick && <IconButton onForest label={t(`Viewing ${viewing ?? 'all warehouses'}. Change warehouse`, `${viewing ?? 'सबै गोदाम'} हेर्दै। गोदाम बदल्नुहोस्`)} onPress={() => setPicking(true)}>
        <Warehouse size={22} color={warehouse ? colors.stamp : colors.onForest}/>
      </IconButton>}
      <IconButton onForest label={bellLabel} badge={items.length} onPress={() => router.push('/notifications')}><Bell size={22} color={colors.onForest}/></IconButton>
    </View>
    {canPick && <Sheet visible={picking} onClose={() => setPicking(false)} title={t('Show figures for', 'कुन गोदामको हिसाब हेर्ने')}>
      <View style={{ paddingBottom: space.sm }}>
        {options.map(o => <Pressable key={o.id || 'all'} accessibilityRole="button" accessibilityState={{ selected: o.id === warehouse }}
          onPress={() => { setWarehouse(o.id); setPicking(false); }}
          style={({ pressed }) => ({ minHeight: 52, paddingHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: pressed ? colors.paper3 : 'transparent' })}>
          <Txt weight={o.id === warehouse ? 'semibold' : 'regular'} style={{ flex: 1 }}>{o.name}</Txt>
          {o.id === warehouse && <Check size={20} color={colors.link}/>}
        </Pressable>)}
      </View>
    </Sheet>}
  </>;
}
